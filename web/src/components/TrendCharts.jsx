import React from 'react';
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { buckets } from '../lib/analytics.js';

const axis = { stroke: 'var(--text-secondary)', fontSize: 12, tickLine: false, axisLine: false };
const tooltipStyle = { contentStyle: { background: 'var(--surface-1)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 13 }, labelStyle: { color: 'var(--text-primary)', fontWeight: 600 } };

export default function TrendCharts({ reviews, range, properties, colorOf }) {
  const { unit, rows } = buckets(reviews, range.from, range.to, properties.map(p => p.slug));
  const per = unit === 'month' ? 'month' : 'week';

  return (
    <section className="grid-2">
      <div className="card">
        <h2>Average rating per {per}</h2>
        <p className="muted small">Out of 10. Gaps mean no reviews that {per}.</p>
        <div className="chart">
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={rows} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="label" {...axis} minTickGap={16} />
              <YAxis domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} {...axis} />
              <Tooltip {...tooltipStyle} formatter={(v, name, item) => [`${v} (${item.payload[item.dataKey + '__n']} reviews)`, name]} />
              {properties.length > 1 && <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />}
              {properties.map(p => (
                <Line key={p.slug} type="monotone" dataKey={p.slug} name={p.name} stroke={colorOf(p.slug)} strokeWidth={2}
                  dot={{ r: 3, strokeWidth: 0, fill: colorOf(p.slug) }} activeDot={{ r: 5, stroke: 'var(--surface-1)', strokeWidth: 2 }} connectNulls={false} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card">
        <h2>Positive vs negative reviews per {per}</h2>
        <p className="muted small">Positive = 8+, neutral = 6–7.9, negative = below 6.</p>
        <div className="chart">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={rows} margin={{ top: 8, right: 12, left: -16, bottom: 0 }} barCategoryGap="20%">
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis dataKey="label" {...axis} minTickGap={16} />
              <YAxis allowDecimals={false} {...axis} />
              <Tooltip {...tooltipStyle} cursor={{ fill: 'var(--hover)' }} />
              <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="negative" name="Negative" stackId="s" fill="var(--neg)" stroke="var(--surface-1)" strokeWidth={1} />
              <Bar dataKey="neutral" name="Neutral" stackId="s" fill="var(--neu)" stroke="var(--surface-1)" strokeWidth={1} />
              <Bar dataKey="positive" name="Positive" stackId="s" fill="var(--pos)" stroke="var(--surface-1)" strokeWidth={1} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </section>
  );
}
