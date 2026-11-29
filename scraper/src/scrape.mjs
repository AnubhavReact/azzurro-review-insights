#!/usr/bin/env node
/**
 * Collects public Booking.com reviews for the configured properties.
 *
 * How it works
 *  1. Open the property page in a real (headless) Chromium. Booking serves a
 *     JS challenge to plain HTTP clients; a real browser passes it like any visitor.
 *  2. Open the reviews panel and capture the `ReviewList` GraphQL request the
 *     page itself makes. Reusing that request means we never hardcode the
 *     hotel id or the persisted-query hash, which Booking rotates.
 *  3. Replay it from inside the page (same cookies/session) sorted NEWEST_FIRST,
 *     paging with skip/limit, politely spaced.
 *  4. Incremental by default: stop once a whole page is already in the DB.
 *  5. If the GraphQL path breaks (schema change), fall back to reading the
 *     review cards rendered in the HTML so a run still yields something.
 *
 * Usage: node src/scrape.mjs [--full] [--only <slug>] [--max-pages N] [--headed]
 */
import { chromium } from 'playwright';
import { PROPERTIES } from './properties.mjs';
import { openDb, upsertReviews, knownIds } from './db.mjs';
import { normalizeCard, normalizeDomCard } from './normalize.mjs';

const args = process.argv.slice(2);
const flag = n => args.includes(n);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);

const FULL = flag('--full');
const ONLY = opt('--only', null);
const MAX_PAGES = Number(opt('--max-pages', 200));
const PAGE_SIZE = 25;
const HEADED = flag('--headed');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const jitter = (min, max) => min + Math.random() * (max - min);
const log = (slug, ...m) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${slug.padEnd(26)}`, ...m);

class SchemaError extends Error {}

/** Retries transient failures (network, 429, 5xx) with exponential backoff. */
async function withRetry(fn, { tries = 4, base = 2000, label = '' } = {}) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (e instanceof SchemaError) throw e; // retrying won't fix a changed schema
      const wait = base * 2 ** i + jitter(0, 1000);
      console.warn(`   retry ${i + 1}/${tries - 1} ${label}: ${e.message} (waiting ${Math.round(wait / 1000)}s)`);
      if (i < tries - 1) await sleep(wait);
    }
  }
  throw lastErr;
}

async function openPropertyPage(ctx, prop) {
  const page = await ctx.newPage();
  let template = null;
  page.on('request', r => {
    const body = r.postData();
    if (!template && body && body.includes('"operationName":"ReviewList"')) {
      try { template = { url: r.url(), body: JSON.parse(body) }; } catch { /* ignore */ }
    }
  });

  await page.goto(`${prop.url}?lang=en-gb`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  // The challenge page has an empty <title>; the real page has the hotel name.
  await page.waitForFunction(() => document.title.trim().length > 0, null, { timeout: 45_000 });
  await page.waitForTimeout(jitter(2500, 4000));

  // Dismiss the cookie banner if present; it can intercept clicks.
  await page.locator('#onetrust-reject-all-handler, #onetrust-accept-btn-handler').first().click({ timeout: 3000 }).catch(() => {});

  const triggers = ['[data-testid="fr-read-all-reviews"]', '[data-testid="read-all-actionable"]', '#reviews-tab-trigger'];
  for (const sel of triggers) {
    if (template) break;
    await page.locator(sel).first().click({ timeout: 5000 }).catch(() => {});
    for (let i = 0; i < 16 && !template; i++) await page.waitForTimeout(500);
  }
  return { page, template };
}

async function fetchReviewPage(page, template, skip) {
  const body = structuredClone(template.body);
  Object.assign(body.variables.input, { sorter: 'NEWEST_FIRST', skip, limit: PAGE_SIZE });
  const res = await page.evaluate(async ({ url, body }) => {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const text = await r.text();
    return { status: r.status, text };
  }, { url: template.url, body });

  if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
  if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
  let json;
  try { json = JSON.parse(res.text); } catch { throw new Error('non-JSON response (likely a challenge page)'); }
  const list = json?.data?.reviewListFrontend;
  if (!list) {
    const msg = json?.errors?.[0]?.message || 'reviewListFrontend missing';
    // PersistedQueryNotFound means the hash rotated mid-run; a fresh page load fixes it.
    if (/persisted/i.test(msg)) throw new Error(msg);
    throw new SchemaError(`unexpected GraphQL shape: ${msg}`);
  }
  if (!Array.isArray(list.reviewCard)) throw new SchemaError('reviewCard array missing');
  return list;
}

async function scrapeViaGraphql(db, prop, page, template, stats) {
  let total = null;
  for (let p = 0; p < MAX_PAGES; p++) {
    const skip = p * PAGE_SIZE;
    const list = await withRetry(() => fetchReviewPage(page, template, skip), { label: `${prop.slug} skip=${skip}` });

    if (p === 0) {
      total = list.reviewsCount ?? null;
      const cats = (list.ratingScores || []).map(s => ({ key: s.name, label: s.translation, score: s.value, count: s.count }));
      db.prepare('INSERT OR REPLACE INTO property_snapshots VALUES (?, ?, ?, ?)')
        .run(prop.slug, new Date().toISOString(), total, JSON.stringify(cats));
      log(prop.slug, `Booking reports ${total} reviews`);
    }

    const cards = list.reviewCard;
    if (!cards.length) break;
    stats.fetched += cards.length;

    const rows = [];
    for (const c of cards) {
      const { row, error } = normalizeCard(c, prop.slug);
      if (row) rows.push(row);
      else { stats.rejected++; console.warn(`   rejected review: ${error}`); }
    }
    const already = knownIds(db, rows.map(r => r.review_id));
    const { inserted, updated } = upsertReviews(db, rows);
    stats.inserted += inserted; stats.updated += updated;
    log(prop.slug, `page ${p + 1}: ${cards.length} fetched, ${inserted} new`);

    if (!FULL && rows.length && already.size === rows.length) { log(prop.slug, 'caught up with stored reviews, stopping'); break; }
    if (cards.length < PAGE_SIZE || (total != null && skip + PAGE_SIZE >= total)) break;
    await sleep(jitter(1500, 3500)); // be polite
  }
}

async function scrapeViaDom(db, prop, page, stats) {
  const cards = await page.$$eval('[data-testid="review-card"]', els => els.map(el => {
    const t = s => el.querySelector(s)?.textContent?.trim() || null;
    return {
      name: el.querySelector('[data-testid="review-avatar"] div')?.textContent?.trim() || null,
      country: t('[data-testid="review-avatar"] img + span, [data-testid="review-avatar"] span'),
      score: t('[data-testid="review-score"]'),
      date: t('[data-testid="review-date"]'),
      title: t('[data-testid="review-title"]'),
      positive: t('[data-testid="review-positive-text"]'),
      negative: t('[data-testid="review-negative-text"]'),
      room: t('[data-testid="review-room-name"]'),
    };
  }));
  stats.fetched += cards.length;
  const rows = [];
  for (const c of cards) {
    const { row, error } = normalizeDomCard(c, prop.slug);
    if (row) rows.push(row); else { stats.rejected++; console.warn(`   rejected (dom): ${error}`); }
  }
  const { inserted, updated } = upsertReviews(db, rows);
  stats.inserted += inserted; stats.updated += updated;
  log(prop.slug, `DOM fallback: ${cards.length} visible cards, ${inserted} new`);
}

async function scrapeProperty(db, browser, prop) {
  const stats = { fetched: 0, inserted: 0, updated: 0, rejected: 0 };
  const run = db.prepare('INSERT INTO scrape_runs (property_slug, started_at) VALUES (?, ?)').run(prop.slug, new Date().toISOString());
  const finish = (status, method, error = null) => db.prepare(
    'UPDATE scrape_runs SET finished_at=?, status=?, method=?, fetched=?, inserted=?, updated=?, rejected=?, error=? WHERE id=?'
  ).run(new Date().toISOString(), status, method, stats.fetched, stats.inserted, stats.updated, stats.rejected, error, run.lastInsertRowid);

  const ctx = await browser.newContext({
    locale: 'en-GB',
    timezoneId: 'Australia/Sydney',
    viewport: { width: 1366, height: 900 },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  });
  try {
    const { page, template } = await withRetry(() => openPropertyPage(ctx, prop), { tries: 3, label: `${prop.slug} page load` });
    if (template) {
      try {
        await scrapeViaGraphql(db, prop, page, template, stats);
        finish('ok', 'graphql');
      } catch (e) {
        log(prop.slug, `GraphQL path failed (${e.message}); trying DOM fallback`);
        await scrapeViaDom(db, prop, page, stats);
        finish('partial', 'dom', e.message);
      }
    } else {
      log(prop.slug, 'ReviewList request not observed; using DOM fallback');
      await scrapeViaDom(db, prop, page, stats);
      finish(stats.inserted || stats.updated ? 'partial' : 'failed', 'dom', 'ReviewList request not observed');
    }
  } catch (e) {
    log(prop.slug, `FAILED: ${e.message}`);
    finish('failed', null, e.message);
  } finally {
    await ctx.close();
  }
  return stats;
}

async function main() {
  const props = PROPERTIES.filter(p => !ONLY || p.slug === ONLY);
  if (!props.length) throw new Error(`unknown property slug: ${ONLY}`);
  const db = openDb();
  const browser = await chromium.launch({ headless: !HEADED });
  const summary = [];
  try {
    for (const prop of props) {
      summary.push({ property: prop.slug, ...(await scrapeProperty(db, browser, prop)) });
      await sleep(jitter(3000, 6000));
    }
  } finally {
    await browser.close();
  }
  console.table(summary);
  const lastRuns = db.prepare(`SELECT property_slug, status FROM scrape_runs WHERE id IN (SELECT MAX(id) FROM scrape_runs GROUP BY property_slug)`).all();
  db.close();
  if (lastRuns.some(r => r.status === 'failed')) process.exitCode = 1;
}

main().catch(e => { console.error(e); process.exit(1); });
