import crypto from 'node:crypto';

// Booking's internal schema isn't documented and drifts. Every field is read
// through a list of candidate paths so a renamed key degrades one column
// instead of breaking the run. Only id/rating/date are mandatory.
const get = (obj, ...paths) => {
  for (const p of paths) {
    const v = p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return null;
};

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decodeEntities = s => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);

const clean = s => (typeof s === 'string' ? decodeEntities(s).replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim() || null : null);

export function toIsoDate(v) {
  if (v == null) return null;
  let d;
  if (typeof v === 'number') d = new Date(v < 1e12 ? v * 1000 : v);
  else if (/^\d+$/.test(String(v))) return toIsoDate(Number(v));
  else if (/^\d{4}-\d{2}-\d{2}/.test(String(v))) return String(v).slice(0, 10);
  else {
    // Free-text dates ("3 November 2026") parse in local time; read them back
    // in local time too, or a UTC conversion shifts them to the previous day.
    d = new Date(v);
    if (Number.isNaN(d.getTime())) return null;
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

export function contentHash(...parts) {
  return 'h_' + crypto.createHash('sha1').update(parts.map(p => p ?? '').join('|')).digest('hex').slice(0, 16);
}

/** Maps one GraphQL `reviewCard` to a DB row. Returns { row } or { error }. */
export function normalizeCard(card, propertySlug) {
  const rating = Number(get(card, 'reviewScore', 'score', 'textDetails.score'));
  const reviewedAt = toIsoDate(get(card, 'reviewedDate', 'reviewDate', 'date'));
  const positive = clean(get(card, 'textDetails.positiveText', 'positiveText', 'pros'));
  const negative = clean(get(card, 'textDetails.negativeText', 'negativeText', 'cons'));
  const title = clean(get(card, 'textDetails.title', 'title'));
  const guestName = clean(get(card, 'guestDetails.username', 'guestDetails.name', 'author.name'));

  if (!Number.isFinite(rating) || rating < 1 || rating > 10) return { error: `bad rating: ${rating}` };
  if (!reviewedAt) return { error: 'missing review date' };

  const slugId = get(card, 'reviewUrl', 'id', 'reviewId');
  const review_id = slugId ? `${propertySlug}:${slugId}` : contentHash(propertySlug, reviewedAt, guestName, title, positive, negative);

  return {
    row: {
      review_id,
      property_slug: propertySlug,
      rating,
      reviewed_at: reviewedAt,
      title,
      positive_text: positive,
      negative_text: negative,
      language: get(card, 'textDetails.lang', 'language'),
      guest_name: guestName,
      guest_country: clean(get(card, 'guestDetails.countryName', 'guestDetails.country')),
      traveller_type: clean(get(card, 'guestDetails.guestTypeTranslation', 'bookingDetails.customerType')),
      room_type: clean(get(card, 'bookingDetails.roomType.name', 'bookingDetails.roomName')),
      nights: Number(get(card, 'bookingDetails.numNights')) || null,
      checkin_date: toIsoDate(get(card, 'bookingDetails.checkinDate')),
      hotel_reply: clean(get(card, 'partnerReply.reply', 'hotelResponse')),
      helpful_votes: Number(get(card, 'helpfulVotesCount')) || 0,
      source: 'graphql',
      raw_json: JSON.stringify(card),
    },
  };
}

/** Maps a review scraped from the rendered HTML (fallback path). */
export function normalizeDomCard(c, propertySlug) {
  const rating = Number(String(c.score || '').replace(',', '.').match(/\d+(\.\d+)?/)?.[0]);
  const reviewedAt = toIsoDate(String(c.date || '').replace(/^Reviewed:\s*/i, ''));
  if (!Number.isFinite(rating) || rating < 1 || rating > 10) return { error: `bad rating: ${c.score}` };
  if (!reviewedAt) return { error: `bad date: ${c.date}` };
  const positive = clean(c.positive), negative = clean(c.negative), title = clean(c.title), guestName = clean(c.name);
  return {
    row: {
      review_id: contentHash(propertySlug, reviewedAt, guestName, title, positive, negative),
      property_slug: propertySlug, rating, reviewed_at: reviewedAt, title,
      positive_text: positive, negative_text: negative, language: null, guest_name: guestName,
      guest_country: clean(c.country), traveller_type: null, room_type: clean(c.room), nights: null,
      checkin_date: null, hotel_reply: null, helpful_votes: 0, source: 'dom', raw_json: JSON.stringify(c),
    },
  };
}
