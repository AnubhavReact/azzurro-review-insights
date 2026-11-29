import React from 'react';
import { addDays, weekLabel, weekSummary } from '../lib/analytics.js';

function Delta({ now, before, digits = 1, invert = false, suffix = '' }) {
  if (now == null || before == null) return <span className="delta muted">no data last week</span>;
  const d = now - before;
  if (Math.abs(d) < 0.05) return <span className="delta muted">no change vs last week</span>;
  const good = invert ? d < 0 : d > 0;
  return (
    <span className={`delta ${good ? 'up' : 'down'}`}>
      <span aria-hidden="true">{d > 0 ? '▲' : '▼'}</span> {Math.abs(d).toFixed(digits)}{suffix} vs last week
    </span>
  );
}

export default function WeekOverview({ reviews, week, setWeek, asOfWeek }) {
  const now = weekSummary(reviews, week);
  const prev = weekSummary(reviews, addDays(week, -7));
  const negPct = s => (s.n ? (s.negative / s.n) * 100 : null);
  const isCurrent = week === asOfWeek;
  const thin = now.n > 0 && now.n < 5;

  return (
    <section className="card week">
      <div className="week-head">
        <h2>{isCurrent ? 'This week' : 'Week of'} <span className="muted">· {weekLabel(week)}</span></h2>
        <div className="week-nav">
          <button onClick={() => setWeek(addDays(week, -7))} aria-label="Previous week">‹ Prev</button>
          <button onClick={() => setWeek(addDays(week, 7))} disabled={isCurrent} aria-label="Next week">Next ›</button>
          {!isCurrent && <button className="link" onClick={() => setWeek(asOfWeek)}>Back to this week</button>}
        </div>
      </div>

      <div className="kpis">
        <div className="kpi hero">
          <span className="kpi-label">Average rating</span>
          <span className="kpi-value">{now.avg != null ? now.avg.toFixed(1) : '—'}<small>/10</small></span>
          <Delta now={now.avg} before={prev.avg} />
        </div>
        <div className="kpi">
          <span className="kpi-label">New reviews</span>
          <span className="kpi-value">{now.n}</span>
          <span className="delta muted">{prev.n} last week</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">Negative reviews <span className="muted">(below 6)</span></span>
          <span className="kpi-value">{negPct(now) != null ? Math.round(negPct(now)) : '—'}<small>%</small></span>
          <Delta now={negPct(now)} before={negPct(prev)} digits={0} invert suffix=" pts" />
        </div>
        <div className="kpi">
          <span className="kpi-label">Positive reviews <span className="muted">(8 and above)</span></span>
          <span className="kpi-value">{now.n ? Math.round((now.positive / now.n) * 100) : '—'}<small>%</small></span>
          <Delta now={now.n ? (now.positive / now.n) * 100 : null} before={prev.n ? (prev.positive / prev.n) * 100 : null} digits={0} suffix=" pts" />
        </div>
      </div>
      {thin && <p className="note">⚠ Only {now.n} reviews this week — one review can move the average a lot. Check the trend below before acting.</p>}
      {now.n === 0 && <p className="note">No reviews published this week yet.</p>}
    </section>
  );
}
