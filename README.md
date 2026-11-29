# Azzurro Hotels: Booking.com Review Insights

A review collector and an operations dashboard for four Azzurro Hotels properties in Sydney. The dashboard is built for non-technical operations staff. It answers three questions: *how are we doing this week, which property needs attention, and what are guests complaining about?*

- **Live demo:** https://azzurro-review-insights.netlify.app
- **Sample data:** [`data/reviews.csv`](data/reviews.csv) (opens in Excel) and [`web/public/data/reviews.json`](web/public/data/reviews.json) (what the dashboard reads)

| Property | Booking.com page |
|---|---|
| Olympic Hotel Paddington | `hotel/au/olympic-paddington` |
| Potts Point | `hotel/au/venus-potts-point-sydney` |
| Central Sydney | `hotel/au/venus-surry-hills` |
| Darling Harbour | `hotel/au/chateau-de-venus` |

---

## Quick start

Requirements: Node.js 20+.

```bash
# 1. Collector
cd scraper
npm install
npx playwright install chromium

npm run scrape:full   # first run: collect everything Booking.com shows (~10 min)
npm run export        # build the dashboard dataset + CSV

# later: fetch only new reviews and rebuild the dataset
npm run update

npm test              # unit tests for parsing and topic tagging

# 2. Dashboard
cd ../web
npm install
npm run dev           # http://localhost:5173
npm run build         # static build in web/dist
```

Collector options:

| Flag | What it does |
|---|---|
| `--full` | Re-read every page, not just until the first already-stored page |
| `--only <slug>` | One property, e.g. `--only olympic-paddington` |
| `--max-pages N` | Safety cap per property (default 200 × 25 reviews) |
| `--headed` | Show the browser window, useful when debugging |

No credentials, cookies or API keys are needed or stored.

---

## Architecture

```
Booking.com ──► scraper/src/scrape.mjs ──► data/reviews.db ──► scraper/src/export.mjs ──► web/public/data/reviews.json ──► React dashboard
               (Playwright, headless)      (SQLite)            (re-map + topic tagging)     + data/reviews.csv              (static, Netlify)
```

```
scraper/
  src/properties.mjs   the four properties (slug = stable key)
  src/scrape.mjs       collection: browser session, GraphQL paging, retries, DOM fallback
  src/normalize.mjs    raw Booking payload → clean row, with validation
  src/db.mjs           SQLite schema + upsert
  src/export.mjs       builds the dashboard JSON and CSV
  test/                node:test unit tests
shared/
  topics.mjs           topic + sentiment classification (used at export time)
web/
  src/lib/analytics.js weeks, averages, trends, auto-generated insights
  src/components/      dashboard sections
```

**Why there is no API server.** The four properties together get about 25 new reviews a week. A scheduled batch job (for example `npm run update` once a day via cron or GitHub Actions, then a redeploy) keeps the data fresh enough. The dashboard is static files, so it is fast, free to host and has nothing to go down. Scraping on every page view would be slow and would get blocked quickly. If live data or write features are needed later (staff notes, acknowledging an issue), a small API over the same SQLite file is the natural next step.

---

## How reviews are collected

Booking.com gives us no API, and plain HTTP requests don't work. The old `reviewlist.html` endpoint returns 404, and property pages redirect non-browser clients to a JavaScript challenge.

The approach:

1. **Real browser session.** Playwright opens the property page in headless Chromium, the same way a visitor does. The challenge completes on its own.
2. **Reuse the page's own request.** Clicking "Read all reviews" makes the page call Booking's internal GraphQL endpoint (`ReviewList`). The scraper captures that request instead of hardcoding the hotel id or the persisted-query hash, because both can change.
3. **Page through it.** The same request is replayed from inside the page (same session) with `sorter: NEWEST_FIRST`, `limit: 25` and increasing `skip`. This returns clean JSON: score, date, liked/disliked text, title, language, guest country, traveller type, room type, nights, check-in date, the hotel's reply and helpful votes. It also returns Booking's own category scores (Staff, Cleanliness, …), which are stored as a snapshot per run.
4. **Store.** Each review is validated and upserted into SQLite. The untouched payload is kept in `raw_json`.

### Reliability and data quality

| Concern | How it's handled |
|---|---|
| **Duplicates** | Primary key = `property slug + Booking review id`. Re-running never duplicates. If the id is ever missing, a stable content hash is used. |
| **New reviews** | Default run reads newest first and stops at the first page that is already fully stored. A daily update takes seconds per property. |
| **Edited reviews** | Upsert refreshes text, score, reply and `last_seen_at`. `first_seen_at` is kept. |
| **Temporary failures** | Network errors, HTTP 429/5xx and rotated query hashes are retried 4 times with exponential backoff and jitter. |
| **Being polite** | One property at a time, 1.5–3.5 s between pages, 3–6 s between properties. |
| **One property failing** | Each property runs in its own browser context. A failure is logged and the others continue. Exit code is non-zero if any failed, so a scheduler can alert. |
| **Page / schema changes** | Fields are read through lists of candidate paths, so a renamed field empties one column instead of crashing. If the GraphQL response shape is unrecognised, the run falls back to parsing the review cards visible in the HTML and is marked `partial`. |
| **Bad records** | Reviews without a valid 1–10 score or a date are rejected and counted, not stored. |
| **Fixing past mistakes** | Because `raw_json` is kept, `export` re-maps every review from its raw payload. Parsing fixes apply to all history without re-scraping. HTML entity decoding was fixed this way. |
| **Visibility** | Every run is recorded in `scrape_runs` (status, method, counts, error). The dashboard's *Data status* panel shows the latest run per property and compares collected vs Booking's reported totals. |

### Limitations

- **This relies on Booking.com's internal, undocumented interface.** It can change without notice, and automated collection is against Booking.com's terms of use. For production I would recommend the **review export in the Booking.com Extranet**, which property owners can download legitimately. The pipeline from `normalize` onwards would take that data with a small CSV adapter.
- **Booking only shows reviews from the last ~3 years.** Collected totals can be lower than the "N reviews" headline, which counts older ones too.
- **Deep pagination is not stable.** On Darling Harbour (4,299 headline), one full pass returned 2,523 reviews. Only 777 of them overlapped with the deeper pages of an earlier pass. The newest ~800 reviews were identical across both passes. So recent data, which is what the weekly dashboard uses, is consistent, while older history comes back as a varying subset. Two passes together gave 3,246 unique reviews with no duplicates, because review ids are stable. Mitigation: an occasional `--full` run adds to the history, and the daily incremental run only reads the stable recent pages.
- **Bot detection may tighten.** If the challenge stops passing headless, `--headed` usually still works. Beyond that it would need a residential IP or the Extranet route. I deliberately did not add evasion tooling.
- **The DOM fallback only sees the first ~10 reviews** and has fewer fields. It is meant to keep data flowing while the main path is fixed, not to replace it.
- Review dates are taken as UTC calendar dates. A review posted late at night Sydney time can land on the neighbouring day.

---

## Review insights: method

**Sentiment** uses the guest's own score. That is more reliable than inferring sentiment from text:

| Score | Band |
|---|---|
| 8 – 10 | Positive |
| 6 – 7.9 | Neutral |
| below 6 | Negative |

**Topics** are keyword/stem patterns in [`shared/topics.mjs`](shared/topics.mjs), tuned by reading reviews from these four properties. The main design choice: Booking already splits every review into **Liked** and **Disliked**. Topics are matched in each half separately:

- a topic in *Disliked* is a **complaint**
- a topic in *Liked* is **praise**

So we know which way a mention points without guessing sentiment sentence by sentence.

Topics: Cleanliness, Check-in, Staff & reception, Noise, Facilities, Location, Room condition, Value for money, plus **Safety & other guests**. The last one was not in the brief. I added it after reading the data: complaints about long-stay residents and feeling unsafe come up repeatedly and are an operations issue on their own.

**Insights** (the "What guests are saying" panel) are generated from the selected week. For example: *"52% of negative reviews in the last 4 weeks mentioned facilities issues (12 of 23)"*. They come with the raw counts so nobody over-reads a percentage. If a week has fewer than 5 negative reviews with comments, the window widens to 4 weeks and says so. The panel also flags topics whose complaint rate jumped compared with the previous 12 weeks, and properties that moved by half a point or more week on week (only when both weeks have at least 3 reviews).

**Coverage (current dataset):** 6,285 reviews, about 88% with comments. 93% of English reviews with comments get at least one topic. The rest are mostly "nothing", "bad" and similar.

**Limitations**

- **English only.** About 30% of reviews are in other languages (French, German, Spanish, Japanese, …). They count towards ratings but usually get no topics, and the feed marks them. A translation step, or an LLM classifier which handles languages natively, is the clear next improvement.
- Keyword matching misses sarcasm and misspellings. A negation inside one box ("not clean" typed into *Liked*) would be read as praise. Broad words ("room", "area") inflate Room condition and Location a little.
- Weekly numbers are small (around 25 reviews a week across four properties, sometimes 2–3 for one property). The dashboard shows counts next to every average and warns when a week is thin.

**Next step if this were going to production:** run an LLM over each review once, at collection time, to return topics + a short issue summary in any language. Store the results next to the keyword tags, and use the keyword tags as a cheap baseline to check the model against.

---

## Dashboard

Top to bottom, in the order an ops manager would read it:

1. **This week.** Average rating, review count, % negative and % positive, each compared with last week. Prev/next lets you step through weeks.
2. **What guests are saying.** Plain-English findings. Click one to see the reviews behind it.
3. **By property.** This week vs last week, the selected period, % negative, and Booking's category scores. Click a row to focus the whole dashboard on that property.
4. **Trends.** Average rating per week (one line per property) and positive/neutral/negative counts per week. Ranges over ~4 months switch to monthly buckets.
5. **Operational topics.** Complaint and praise share per topic. Click a topic to filter the feed.
6. **Reviews.** Searchable feed with rating, topic and sort filters, liked/disliked text, topic chips and the hotel's reply.
7. **Data status.** When data was last collected and whether each property's run succeeded.

The global filters (property, date range) apply to everything. "This week" means the Monday–Sunday week containing the last collection date, not today's date. That way a dashboard opened days after the last update still shows data, and the header says when that was.

Works on mobile and in dark mode.

---

## Assumptions

- "Current week" = Monday–Sunday, Sydney time, anchored on the last data collection.
- Ratings are on Booking's 1–10 scale and are not converted to stars.
- Guest usernames are stored in the local database but left out of the committed sample data and the dashboard. Staff don't need them to act on feedback.

## Built with

Node.js, Playwright, SQLite (better-sqlite3), React 18, Vite, Recharts, Netlify. I used Claude Code as an AI coding assistant during the build.
