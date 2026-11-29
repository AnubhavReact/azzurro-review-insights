import React from 'react';
import { buildInsights } from '../lib/analytics.js';

const ICON = { negative: '⚠', warning: '↗', positive: '✓' };

export default function Insights({ reviews, properties, week, onTopic }) {
  const items = buildInsights({ reviews, properties, weekStartIso: week });
  return (
    <section className="card">
      <h2>What guests are saying</h2>
      <p className="muted small">Generated automatically from review comments. Click a finding to read the reviews behind it.</p>
      <ul className="insights">
        {items.map((it, i) => (
          <li key={i} className={`insight ${it.tone}`}>
            <span className="insight-icon" aria-hidden="true">{ICON[it.tone]}</span>
            <div>
              {it.topic
                ? <button className="insight-text link" onClick={() => onTopic(it.topic)}>{it.text}</button>
                : <span className="insight-text">{it.text}</span>}
              {it.detail && <span className="insight-detail">{it.detail}</span>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
