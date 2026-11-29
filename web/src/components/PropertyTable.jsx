import React from 'react';
import { addDays, weekSummary, summarise, inRange } from '../lib/analytics.js';

const fmt = v => (v == null ? '—' : v.toFixed(1));

function Change({ a, b }) {
  if (a == null || b == null) return <span className="muted">—</span>;
  const d = a - b;
  if (Math.abs(d) < 0.05) return <span className="muted">0.0</span>;
  return <span className={d > 0 ? 'up' : 'down'}>{d > 0 ? '▲' : '▼'} {Math.abs(d).toFixed(1)}</span>;
}

export default function PropertyTable({ data, week, range, colorOf, selected, onSelect }) {
  const rows = data.properties.map(p => {
    const own = data.reviews.filter(r => r.property === p.slug);
    const cur = weekSummary(own, week), prev = weekSummary(own, addDays(week, -7));
    const period = summarise(own.filter(r => inRange(r, range.from, range.to)));
    const cats = Object.fromEntries((p.categoryScores || []).map(c => [c.key, c.score]));
    return { p, cur, prev, period, cats };
  });

  return (
    <section className="card">
      <h2>By property</h2>
      <p className="muted small">Click a row to focus the whole dashboard on that property. Category scores are Booking.com’s own published averages.</p>
      <div className="table-wrap">
        <table className="props">
          <thead>
            <tr>
              <th>Property</th>
              <th className="num">This week</th>
              <th className="num">Last week</th>
              <th className="num">Change</th>
              <th className="num">Selected period</th>
              <th className="num">Negative %</th>
              <th className="num">Cleanliness</th>
              <th className="num">Staff</th>
              <th className="num">Value</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, cur, prev, period, cats }) => (
              <tr key={p.slug} className={selected === p.slug ? 'selected' : ''} onClick={() => onSelect(selected === p.slug ? 'all' : p.slug)} tabIndex={0}
                onKeyDown={e => e.key === 'Enter' && onSelect(selected === p.slug ? 'all' : p.slug)}>
                <td><span className="swatch" style={{ background: colorOf(p.slug) }} />{p.name}</td>
                <td className="num strong">{fmt(cur.avg)} <span className="muted small">({cur.n})</span></td>
                <td className="num">{fmt(prev.avg)} <span className="muted small">({prev.n})</span></td>
                <td className="num"><Change a={cur.avg} b={prev.avg} /></td>
                <td className="num">{fmt(period.avg)} <span className="muted small">({period.n})</span></td>
                <td className="num">{period.n ? Math.round((period.negative / period.n) * 100) + '%' : '—'}</td>
                <td className="num">{fmt(cats.hotel_clean)}</td>
                <td className="num">{fmt(cats.hotel_staff)}</td>
                <td className="num">{fmt(cats.hotel_value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">Numbers in brackets are review counts.</p>
    </section>
  );
}
