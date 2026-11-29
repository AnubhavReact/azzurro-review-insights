import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.resolve(here, '../../data');
export const DB_PATH = process.env.REVIEWS_DB || path.join(DATA_DIR, 'reviews.db');

export function openDb() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS reviews (
      review_id      TEXT PRIMARY KEY,      -- Booking review slug, or a content hash fallback
      property_slug  TEXT NOT NULL,
      rating         REAL NOT NULL,         -- Booking score, 1-10
      reviewed_at    TEXT NOT NULL,         -- ISO date the review was published
      title          TEXT,
      positive_text  TEXT,                  -- "Liked"
      negative_text  TEXT,                  -- "Disliked"
      language       TEXT,
      guest_name     TEXT,
      guest_country  TEXT,
      traveller_type TEXT,
      room_type      TEXT,
      nights         INTEGER,
      checkin_date   TEXT,
      hotel_reply    TEXT,
      helpful_votes  INTEGER,
      source         TEXT NOT NULL,         -- 'graphql' | 'dom'
      raw_json       TEXT,                  -- untouched payload, so we can re-map without re-scraping
      first_seen_at  TEXT NOT NULL,
      last_seen_at   TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_reviews_prop_date ON reviews(property_slug, reviewed_at);

    CREATE TABLE IF NOT EXISTS property_snapshots (
      property_slug  TEXT NOT NULL,
      captured_at    TEXT NOT NULL,
      total_reviews  INTEGER,
      category_scores TEXT,                 -- JSON: Booking's own Staff/Cleanliness/... averages
      PRIMARY KEY (property_slug, captured_at)
    );

    CREATE TABLE IF NOT EXISTS scrape_runs (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      property_slug TEXT NOT NULL,
      started_at    TEXT NOT NULL,
      finished_at   TEXT,
      status        TEXT,                   -- ok | partial | failed
      method        TEXT,
      fetched       INTEGER DEFAULT 0,
      inserted      INTEGER DEFAULT 0,
      updated       INTEGER DEFAULT 0,
      rejected      INTEGER DEFAULT 0,
      error         TEXT
    );
  `);
  return db;
}

export function upsertReviews(db, rows) {
  const now = new Date().toISOString();
  const exists = db.prepare('SELECT 1 FROM reviews WHERE review_id = ?');
  const upsert = db.prepare(`
    INSERT INTO reviews (review_id, property_slug, rating, reviewed_at, title, positive_text, negative_text,
      language, guest_name, guest_country, traveller_type, room_type, nights, checkin_date, hotel_reply,
      helpful_votes, source, raw_json, first_seen_at, last_seen_at)
    VALUES (@review_id, @property_slug, @rating, @reviewed_at, @title, @positive_text, @negative_text,
      @language, @guest_name, @guest_country, @traveller_type, @room_type, @nights, @checkin_date, @hotel_reply,
      @helpful_votes, @source, @raw_json, @now, @now)
    ON CONFLICT(review_id) DO UPDATE SET
      rating = excluded.rating, title = excluded.title,
      positive_text = excluded.positive_text, negative_text = excluded.negative_text,
      hotel_reply = excluded.hotel_reply, helpful_votes = excluded.helpful_votes,
      raw_json = COALESCE(excluded.raw_json, reviews.raw_json),
      last_seen_at = excluded.last_seen_at
  `);
  let inserted = 0, updated = 0;
  const tx = db.transaction(list => {
    for (const r of list) {
      if (exists.get(r.review_id)) updated++; else inserted++;
      upsert.run({ ...r, now });
    }
  });
  tx(rows);
  return { inserted, updated };
}

export function knownIds(db, ids) {
  if (!ids.length) return new Set();
  const q = db.prepare(`SELECT review_id FROM reviews WHERE review_id IN (${ids.map(() => '?').join(',')})`);
  return new Set(q.all(...ids).map(r => r.review_id));
}
