#!/usr/bin/env node
/**
 * Builds the dashboard dataset from SQLite:
 *  - re-normalises every GraphQL review from its stored raw payload, so mapping
 *    fixes apply to old data without re-scraping
 *  - drops DOM-fallback rows that duplicate a GraphQL row
 *  - tags sentiment + operational topics
 *  - writes web/public/data/reviews.json for the dashboard
 *  - writes data/reviews.csv as a spreadsheet-friendly sample of the dataset
 */
import fs from 'node:fs';
import path from 'node:path';
import { openDb, DATA_DIR } from './db.mjs';
import { normalizeCard } from './normalize.mjs';
import { PROPERTIES } from './properties.mjs';
import { classify, meaningful } from '../../shared/topics.mjs';

const WEB_OUT = path.resolve(DATA_DIR, '../web/public/data/reviews.json');
const CSV_OUT = path.join(DATA_DIR, 'reviews.csv');

const db = openDb();
const rows = db.prepare('SELECT * FROM reviews ORDER BY reviewed_at DESC').all();

let remapped = 0, droppedDup = 0;
const seen = new Set();
const out = [];
for (const r of rows) {
  let row = r;
  if (r.source === 'graphql' && r.raw_json) {
    const { row: fresh } = normalizeCard(JSON.parse(r.raw_json), r.property_slug);
    if (fresh) { row = { ...r, ...fresh }; remapped++; }
  }
  // Same guest + date + property + score = same review seen via two collection paths.
  const fp = [row.property_slug, row.reviewed_at, row.guest_name, row.rating].join('|');
  if (seen.has(fp) && row.source === 'dom') { droppedDup++; continue; }
  seen.add(fp);

  const hasText = meaningful(row.positive_text) || meaningful(row.negative_text) || meaningful(row.title);
  out.push({
    id: row.review_id,
    property: row.property_slug,
    rating: row.rating,
    date: row.reviewed_at,
    title: row.title,
    liked: row.positive_text,
    disliked: row.negative_text,
    lang: row.language,
    country: row.guest_country,
    travellerType: row.traveller_type,
    room: row.room_type,
    nights: row.nights,
    reply: row.hotel_reply,
    hasText,
    ...classify(row),
  });
}

const latestSnapshot = db.prepare(`
  SELECT s.* FROM property_snapshots s
  JOIN (SELECT property_slug, MAX(captured_at) m FROM property_snapshots GROUP BY property_slug) l
    ON l.property_slug = s.property_slug AND l.m = s.captured_at`).all();
const lastRuns = db.prepare(`
  SELECT property_slug, finished_at, status, method, fetched, inserted, error FROM scrape_runs
  WHERE id IN (SELECT MAX(id) FROM scrape_runs GROUP BY property_slug)`).all();

const dataset = {
  generatedAt: new Date().toISOString(),
  properties: PROPERTIES.map(p => {
    const snap = latestSnapshot.find(s => s.property_slug === p.slug);
    const run = lastRuns.find(x => x.property_slug === p.slug);
    return {
      slug: p.slug, name: p.name, url: p.url,
      bookingTotalReviews: snap?.total_reviews ?? null,
      categoryScores: snap ? JSON.parse(snap.category_scores) : [],
      collected: out.filter(r => r.property === p.slug).length,
      lastRun: run ?? null,
    };
  }),
  reviews: out,
};

fs.mkdirSync(path.dirname(WEB_OUT), { recursive: true });
fs.writeFileSync(WEB_OUT, JSON.stringify(dataset));

const nameOf = Object.fromEntries(PROPERTIES.map(p => [p.slug, p.name]));
const cols = ['property', 'date', 'rating', 'sentiment', 'title', 'liked', 'disliked', 'complaint_topics', 'praise_topics', 'country', 'traveller_type', 'room', 'nights', 'language', 'hotel_replied'];
const esc = v => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const csv = [cols.join(','), ...out.map(r => [
  nameOf[r.property], r.date, r.rating, r.sentiment, r.title, r.liked, r.disliked,
  r.complaints.join('; '), r.praise.join('; '), r.country, r.travellerType, r.room, r.nights, r.lang, r.reply ? 'yes' : 'no',
].map(esc).join(','))].join('\n');
fs.writeFileSync(CSV_OUT, csv);
db.close();

const withText = out.filter(r => r.hasText).length;
const tagged = out.filter(r => r.complaints.length || r.praise.length).length;
console.log(`exported ${out.length} reviews (${remapped} re-mapped, ${droppedDup} duplicates dropped)`);
console.log(`  with text: ${withText}  ·  topic-tagged: ${tagged} (${Math.round((tagged / Math.max(withText, 1)) * 100)}% of reviews with text)`);
console.log(`  -> ${path.relative(process.cwd(), WEB_OUT)}\n  -> ${path.relative(process.cwd(), CSV_OUT)}`);
