import React from 'react';

const when = iso => (iso ? new Date(iso).toLocaleString('en-AU', { timeZone: 'Australia/Sydney', dateStyle: 'medium', timeStyle: 'short' }) : '—');
const STATUS = { ok: '✓ OK', partial: '⚠ Partial', failed: '✕ Failed' };

export default function DataHealth({ properties, generatedAt }) {
  return (
    <section className="card health">
      <h2>Data status</h2>
      <p className="muted small">Booking.com shows reviews from the last 3 years. Dashboard data built {when(generatedAt)} (Sydney time).</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Property</th><th className="num">Collected</th><th className="num">On Booking.com</th><th>Last collection</th><th>Status</th></tr>
          </thead>
          <tbody>
            {properties.map(p => (
              <tr key={p.slug}>
                <td><a href={p.url} target="_blank" rel="noreferrer">{p.name}</a></td>
                <td className="num">{p.collected.toLocaleString()}</td>
                <td className="num">{p.bookingTotalReviews?.toLocaleString() ?? '—'}</td>
                <td>{when(p.lastRun?.finished_at)}</td>
                <td className={`status ${p.lastRun?.status}`}>{STATUS[p.lastRun?.status] ?? '—'}{p.lastRun?.error ? ` · ${p.lastRun.error}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
