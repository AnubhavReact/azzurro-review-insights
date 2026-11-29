// All dates are 'YYYY-MM-DD' strings and all date math is done in UTC on
// those strings, so the browser's timezone can never shift a review into the
// wrong week.

export const TOPIC_LABELS = {
  cleanliness: 'Cleanliness',
  checkin: 'Check-in',
  staff: 'Staff & reception',
  noise: 'Noise',
  facilities: 'Facilities',
  location: 'Location',
  room: 'Room condition',
  safety: 'Safety & other guests',
  value: 'Value for money',
};
export const TOPIC_KEYS = Object.keys(TOPIC_LABELS);

const toDate = iso => new Date(iso + 'T00:00:00Z');
const toIso = d => d.toISOString().slice(0, 10);

export function addDays(iso, n) {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toIso(d);
}

/** Monday of the week containing `iso`. */
export function weekStart(iso) {
  const d = toDate(iso);
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0
  d.setUTCDate(d.getUTCDate() - dow);
  return toIso(d);
}

export function monthStart(iso) {
  return iso.slice(0, 8) + '01';
}

const fmtShort = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fmtLong = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const fmtMonth = new Intl.DateTimeFormat('en-AU', { month: 'short', year: '2-digit', timeZone: 'UTC' });
export const shortDate = iso => fmtShort.format(toDate(iso));
export const longDate = iso => fmtLong.format(toDate(iso));
export const monthLabel = iso => fmtMonth.format(toDate(iso));
export const weekLabel = start => `${shortDate(start)} – ${shortDate(addDays(start, 6))}`;

export const inRange = (r, from, to) => (!from || r.date >= from) && (!to || r.date <= to);

export function average(list) {
  if (!list.length) return null;
  return list.reduce((s, r) => s + r.rating, 0) / list.length;
}

export function summarise(list) {
  const out = { n: list.length, avg: average(list), positive: 0, neutral: 0, negative: 0 };
  for (const r of list) out[r.sentiment]++;
  return out;
}

export function weekSummary(reviews, start) {
  const end = addDays(start, 6);
  return summarise(reviews.filter(r => r.date >= start && r.date <= end));
}

/**
 * Buckets reviews by week (or month for long ranges) between from..to.
 * Returns [{ key, label, n, avg, positive, neutral, negative, byProperty }].
 */
export function buckets(reviews, from, to, propertySlugs) {
  const days = (toDate(to) - toDate(from)) / 86400000;
  const monthly = days > 120;
  const keyOf = monthly ? monthStart : weekStart;
  const map = new Map();
  let k = keyOf(from);
  while (k <= to) {
    map.set(k, []);
    k = monthly ? toIso(new Date(Date.UTC(+k.slice(0, 4), +k.slice(5, 7), 1))) : addDays(k, 7);
  }
  for (const r of reviews) {
    const list = map.get(keyOf(r.date));
    if (list) list.push(r);
  }
  return {
    unit: monthly ? 'month' : 'week',
    rows: [...map.entries()].map(([key, list]) => {
      const s = summarise(list);
      const row = { key, label: monthly ? monthLabel(key) : shortDate(key), ...s, avg: s.avg == null ? null : +s.avg.toFixed(2) };
      for (const slug of propertySlugs) {
        const sub = list.filter(r => r.property === slug);
        row[slug] = sub.length ? +average(sub).toFixed(2) : null;
        row[slug + '__n'] = sub.length;
      }
      return row;
    }),
  };
}

/** Topic counts over reviews that actually have comments. */
export function topicStats(list) {
  const commented = list.filter(r => r.hasText);
  const negWithText = commented.filter(r => r.sentiment === 'negative');
  return {
    commented: commented.length,
    negativeCommented: negWithText.length,
    topics: TOPIC_KEYS.map(key => ({
      key,
      label: TOPIC_LABELS[key],
      complaints: commented.filter(r => r.complaints.includes(key)).length,
      praise: commented.filter(r => r.praise.includes(key)).length,
      inNegative: negWithText.filter(r => r.complaints.includes(key)).length,
    })),
  };
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

/**
 * Plain-English findings for the selected week. When the week is too thin to
 * say anything honest (< MIN negative reviews with comments) the topic findings
 * widen to the last 4 weeks and say so.
 */
export function buildInsights({ reviews, properties, weekStartIso }) {
  const MIN = 5;
  const out = [];
  const weekEnd = addDays(weekStartIso, 6);
  const thisWeek = reviews.filter(r => r.date >= weekStartIso && r.date <= weekEnd);

  let window = thisWeek, windowLabel = 'this week';
  if (thisWeek.filter(r => r.sentiment === 'negative' && r.hasText).length < MIN) {
    const from = addDays(weekStartIso, -21);
    window = reviews.filter(r => r.date >= from && r.date <= weekEnd);
    windowLabel = 'in the last 4 weeks';
  }
  const ts = topicStats(window);
  const topNeg = [...ts.topics].sort((a, b) => b.inNegative - a.inNegative);

  if (ts.negativeCommented) {
    const [t1, t2] = topNeg;
    if (t1.inNegative) {
      out.push({
        tone: 'negative', topic: t1.key,
        text: `${pct(t1.inNegative, ts.negativeCommented)}% of negative reviews ${windowLabel} mentioned ${t1.label.toLowerCase()} issues`,
        detail: `${t1.inNegative} of ${ts.negativeCommented} negative reviews with comments`,
      });
    }
    if (t2?.inNegative) {
      out.push({
        tone: 'negative', topic: t2.key,
        text: `${t2.label} came up in ${pct(t2.inNegative, ts.negativeCommented)}% of negative reviews ${windowLabel}`,
        detail: `${t2.inNegative} of ${ts.negativeCommented}`,
      });
    }
  } else {
    out.push({ tone: 'positive', text: `No negative reviews with comments ${windowLabel}`, detail: '' });
  }

  // Rising issue: complaint rate in the window vs the 12 weeks before it.
  const windowStart = window === thisWeek ? weekStartIso : addDays(weekStartIso, -21);
  const baseTo = addDays(windowStart, -1), baseFrom = addDays(windowStart, -7 * 12);
  const base = topicStats(reviews.filter(r => r.date >= baseFrom && r.date <= baseTo));
  if (base.commented >= 30 && ts.commented >= MIN) {
    const rising = ts.topics
      .map(t => {
        const b = base.topics.find(x => x.key === t.key);
        return { ...t, now: t.complaints / ts.commented, before: b.complaints / base.commented };
      })
      .filter(t => t.complaints >= 3 && t.now - t.before >= 0.08)
      .sort((a, b) => (b.now - b.before) - (a.now - a.before))[0];
    if (rising) {
      out.push({
        tone: 'warning', topic: rising.key,
        text: `${rising.label} complaints are up: ${pct(rising.complaints, ts.commented)}% of commented reviews ${windowLabel}, vs ${Math.round(rising.before * 100)}% normally`,
        detail: 'Compared with the previous 12 weeks',
      });
    }
  }

  // Biggest week-on-week movement by property (only with enough reviews both weeks).
  const prevStart = addDays(weekStartIso, -7);
  const moves = properties.map(p => {
    const own = reviews.filter(r => r.property === p.slug);
    const a = weekSummary(own, weekStartIso), b = weekSummary(own, prevStart);
    return { p, a, b, delta: a.avg != null && b.avg != null ? a.avg - b.avg : null };
  }).filter(m => m.delta != null && m.a.n >= 3 && m.b.n >= 3);
  const drop = [...moves].sort((x, y) => x.delta - y.delta)[0];
  if (drop && drop.delta <= -0.5) {
    out.push({
      tone: 'negative', property: drop.p.slug,
      text: `${drop.p.name} dropped ${Math.abs(drop.delta).toFixed(1)} points this week (${drop.b.avg.toFixed(1)} → ${drop.a.avg.toFixed(1)})`,
      detail: `${drop.a.n} reviews this week, ${drop.b.n} last week`,
    });
  }
  const rise = [...moves].sort((x, y) => y.delta - x.delta)[0];
  if (rise && rise.delta >= 0.5) {
    out.push({
      tone: 'positive', property: rise.p.slug,
      text: `${rise.p.name} improved ${rise.delta.toFixed(1)} points this week (${rise.b.avg.toFixed(1)} → ${rise.a.avg.toFixed(1)})`,
      detail: `${rise.a.n} reviews this week, ${rise.b.n} last week`,
    });
  }

  const topPraise = [...ts.topics].sort((a, b) => b.praise - a.praise)[0];
  if (topPraise?.praise) {
    out.push({
      tone: 'positive', topic: topPraise.key,
      text: `Guests most often praised ${topPraise.label.toLowerCase()} ${windowLabel}`,
      detail: `${topPraise.praise} of ${ts.commented} reviews with comments`,
    });
  }
  return out;
}
