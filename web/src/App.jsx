import React, { useEffect, useMemo, useState } from 'react';
import { addDays, weekStart, longDate, inRange } from './lib/analytics.js';
import Filters from './components/Filters.jsx';
import WeekOverview from './components/WeekOverview.jsx';
import Insights from './components/Insights.jsx';
import PropertyTable from './components/PropertyTable.jsx';
import TrendCharts from './components/TrendCharts.jsx';
import TopicChart from './components/TopicChart.jsx';
import ReviewFeed from './components/ReviewFeed.jsx';
import DataHealth from './components/DataHealth.jsx';

// Fixed categorical order: colour follows the property, never its rank.
export const PROPERTY_COLORS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)'];

const PRESETS = { '4w': 28, '3m': 91, '12m': 365, all: 365 * 3 + 1 };

const sydneyDate = iso =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [property, setProperty] = useState('all');
  const [preset, setPreset] = useState('3m');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [week, setWeek] = useState(null);
  const [feedFilter, setFeedFilter] = useState({ topic: '', sentiment: '' });

  useEffect(() => {
    fetch('/data/reviews.json')
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
      .then(d => { setData(d); setWeek(weekStart(sydneyDate(d.generatedAt))); })
      .catch(e => setError(e.message));
  }, []);

  const asOf = data ? sydneyDate(data.generatedAt) : null;
  const range = useMemo(() => {
    if (!asOf) return { from: '', to: '' };
    if (preset === 'custom') return { from: custom.from || addDays(asOf, -90), to: custom.to || asOf };
    return { from: addDays(asOf, -PRESETS[preset] + 1), to: asOf };
  }, [asOf, preset, custom]);

  const properties = data?.properties ?? [];
  const byProperty = useMemo(
    () => (data ? data.reviews.filter(r => property === 'all' || r.property === property) : []),
    [data, property]
  );
  const inDateRange = useMemo(() => byProperty.filter(r => inRange(r, range.from, range.to)), [byProperty, range]);

  if (error) return <div className="state">Couldn’t load review data ({error}). Run <code>npm run update</code> in <code>scraper/</code>.</div>;
  if (!data) return <div className="state">Loading reviews…</div>;

  const colorOf = slug => PROPERTY_COLORS[properties.findIndex(p => p.slug === slug)];
  const nameOf = slug => properties.find(p => p.slug === slug)?.name ?? slug;
  const showTopicInFeed = topic => {
    setFeedFilter(f => ({ ...f, topic, sentiment: '' }));
    document.getElementById('feed')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Guest Review Insights</h1>
          <p className="sub">Azzurro Hotels · Booking.com reviews · updated {longDate(asOf)}</p>
        </div>
        <Filters
          properties={properties} property={property} setProperty={setProperty}
          preset={preset} setPreset={setPreset} custom={custom} setCustom={setCustom} range={range}
        />
      </header>

      <main>
        <WeekOverview reviews={byProperty} week={week} setWeek={setWeek} asOfWeek={weekStart(asOf)} />
        <Insights reviews={byProperty} properties={property === 'all' ? properties : properties.filter(p => p.slug === property)} week={week} onTopic={showTopicInFeed} />
        <PropertyTable data={data} week={week} range={range} colorOf={colorOf} selected={property} onSelect={setProperty} />
        <TrendCharts reviews={inDateRange} range={range} properties={property === 'all' ? properties : properties.filter(p => p.slug === property)} colorOf={colorOf} />
        <TopicChart reviews={inDateRange} onTopic={showTopicInFeed} />
        <ReviewFeed reviews={inDateRange} filter={feedFilter} setFilter={setFeedFilter} nameOf={nameOf} colorOf={colorOf} showProperty={property === 'all'} />
        <DataHealth properties={properties} generatedAt={data.generatedAt} />
      </main>
    </div>
  );
}
