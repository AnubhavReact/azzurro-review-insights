import React from 'react';
import { topicStats } from '../lib/analytics.js';

// Plain HTML bars: easier to read and click than an SVG chart for a ranked list.
export default function TopicChart({ reviews, onTopic }) {
  const ts = topicStats(reviews);
  const rows = [...ts.topics].sort((a, b) => b.complaints - a.complaints);
  const max = Math.max(1, ...rows.map(r => Math.max(r.complaints, r.praise)));
  const pct = n => (ts.commented ? Math.round((n / ts.commented) * 100) : 0);

  return (
    <section className="card">
      <h2>Operational topics</h2>
      <p className="muted small">
        Share of the {ts.commented.toLocaleString()} reviews with comments in this period that complain about, or praise, each area.
        Click a topic to read those reviews.
      </p>
      <div className="topic-legend">
        <span><i className="sw neg" /> Complaints (from “Disliked”)</span>
        <span><i className="sw pos" /> Praise (from “Liked”)</span>
      </div>
      <ul className="topics">
        {rows.map(t => (
          <li key={t.key}>
            <button className="topic-row" onClick={() => onTopic(t.key)} title={`Show reviews about ${t.label}`}>
              <span className="topic-name">{t.label}</span>
              <span className="bars">
                <span className="bar-line">
                  <span className="bar neg" style={{ width: `${(t.complaints / max) * 100}%` }} />
                  <span className="bar-val">{pct(t.complaints)}% <span className="muted">({t.complaints})</span></span>
                </span>
                <span className="bar-line">
                  <span className="bar pos" style={{ width: `${(t.praise / max) * 100}%` }} />
                  <span className="bar-val">{pct(t.praise)}% <span className="muted">({t.praise})</span></span>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
