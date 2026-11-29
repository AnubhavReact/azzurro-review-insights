import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCard, normalizeDomCard, toIsoDate, decodeEntities } from '../src/normalize.mjs';

const card = {
  reviewUrl: 'abc123',
  reviewScore: 7,
  reviewedDate: 1764374400, // seconds
  textDetails: { title: 'Nice', positiveText: 'Great&#39;s   location', negativeText: 'Noisy<br/>street', lang: 'en' },
  guestDetails: { username: 'Sam', countryName: 'Australia', guestTypeTranslation: 'Couple' },
  bookingDetails: { roomType: { name: 'Double' }, numNights: 2, checkinDate: '2026-11-20' },
  partnerReply: { reply: 'Thanks!' },
};

test('maps a GraphQL review card', () => {
  const { row } = normalizeCard(card, 'olympic-paddington');
  assert.equal(row.review_id, 'olympic-paddington:abc123');
  assert.equal(row.rating, 7);
  assert.equal(row.reviewed_at, '2025-11-29');
  assert.equal(row.positive_text, "Great's location");
  assert.equal(row.negative_text, 'Noisy street');
  assert.equal(row.room_type, 'Double');
  assert.equal(row.nights, 2);
  assert.equal(row.hotel_reply, 'Thanks!');
});

test('rejects reviews without a valid rating or date', () => {
  assert.ok(normalizeCard({ ...card, reviewScore: null }, 'x').error);
  assert.ok(normalizeCard({ ...card, reviewScore: 42 }, 'x').error);
  assert.ok(normalizeCard({ ...card, reviewedDate: undefined }, 'x').error);
});

test('falls back to a stable content hash when Booking gives no id', () => {
  const { reviewUrl, ...noId } = card;
  const a = normalizeCard(noId, 'x').row.review_id;
  const b = normalizeCard(noId, 'x').row.review_id;
  assert.match(a, /^h_[0-9a-f]{16}$/);
  assert.equal(a, b);
});

test('same review id is scoped per property', () => {
  assert.notEqual(normalizeCard(card, 'a').row.review_id, normalizeCard(card, 'b').row.review_id);
});

test('DOM fallback parses score and "Reviewed:" dates', () => {
  const { row } = normalizeDomCard({ score: 'Scored 8.0', date: 'Reviewed: 3 November 2026', positive: 'Clean' }, 'x');
  assert.equal(row.rating, 8);
  assert.equal(row.reviewed_at, '2026-11-03');
  assert.equal(row.source, 'dom');
});

test('date and entity helpers', () => {
  assert.equal(toIsoDate('2026-11-03'), '2026-11-03');
  assert.equal(toIsoDate('not a date'), null);
  assert.equal(decodeEntities('Tom &amp; Jerry &quot;hi&quot;'), 'Tom & Jerry "hi"');
});
