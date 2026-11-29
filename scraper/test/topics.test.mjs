import { test } from 'node:test';
import assert from 'node:assert/strict';
import { topicsIn, classify, meaningful, sentimentOf } from '../../shared/topics.mjs';

test('finds operational topics', () => {
  assert.deepEqual(topicsIn('The room was dirty and the bathroom smelled').sort(), ['cleanliness', 'room']);
  assert.ok(topicsIn('Receptionist was rude at check in').includes('staff'));
  assert.ok(topicsIn('Receptionist was rude at check in').includes('checkin'));
  assert.ok(topicsIn('Very loud music all night').includes('noise'));
  assert.ok(topicsIn('Long term tenants made it feel unsafe').includes('safety'));
});

test('ignores empty answers', () => {
  for (const t of ['Nothing', 'n/a', 'N/A.', '-', 'nothing really', null, '']) {
    assert.equal(meaningful(t), false, String(t));
    assert.deepEqual(topicsIn(t), []);
  }
});

test('liked text counts as praise, disliked as complaint', () => {
  const c = classify({ rating: 5, positive_text: 'Great location', negative_text: 'Dirty sheets' });
  assert.deepEqual(c.praise, ['location']);
  assert.deepEqual(c.complaints, ['cleanliness']);
  assert.equal(c.sentiment, 'negative');
});

test('sentiment bands', () => {
  assert.equal(sentimentOf(9), 'positive');
  assert.equal(sentimentOf(8), 'positive');
  assert.equal(sentimentOf(7.9), 'neutral');
  assert.equal(sentimentOf(6), 'neutral');
  assert.equal(sentimentOf(5.9), 'negative');
});
