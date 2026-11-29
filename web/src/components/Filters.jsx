import React from 'react';
import { longDate } from '../lib/analytics.js';

const PRESET_LABELS = { '4w': 'Last 4 weeks', '3m': 'Last 3 months', '12m': 'Last 12 months', all: 'All (3 years)', custom: 'Custom' };

export default function Filters({ properties, property, setProperty, preset, setPreset, custom, setCustom, range }) {
  return (
    <div className="filters">
      <label className="field">
        <span>Property</span>
        <select value={property} onChange={e => setProperty(e.target.value)}>
          <option value="all">All properties</option>
          {properties.map(p => <option key={p.slug} value={p.slug}>{p.name}</option>)}
        </select>
      </label>
      <label className="field">
        <span>Date range</span>
        <select value={preset} onChange={e => setPreset(e.target.value)}>
          {Object.entries(PRESET_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      {preset === 'custom' && (
        <>
          <label className="field">
            <span>From</span>
            <input type="date" value={custom.from || range.from} onChange={e => setCustom(c => ({ ...c, from: e.target.value }))} />
          </label>
          <label className="field">
            <span>To</span>
            <input type="date" value={custom.to || range.to} onChange={e => setCustom(c => ({ ...c, to: e.target.value }))} />
          </label>
        </>
      )}
      {preset !== 'custom' && <p className="range-hint">{longDate(range.from)} – {longDate(range.to)}</p>}
    </div>
  );
}
