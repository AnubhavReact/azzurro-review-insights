import React, { useMemo, useState, useEffect } from 'react';
import { TOPIC_LABELS, TOPIC_KEYS, longDate } from '../lib/analytics.js';

const PAGE = 20;

function Score({ rating, sentiment }) {
  return <span className={`score ${sentiment}`} title={`${rating} out of 10`}>{Number.isInteger(rating) ? rating : rating.toFixed(1)}</span>;
}

function Review({ r, nameOf, colorOf, showProperty }) {
  const [open, setOpen] = useState(false);
  return (
    <article className="review">
      <div className="review-head">
        <Score rating={r.rating} sentiment={r.sentiment} />
        <div className="review-meta">
          <strong>{r.title || (r.hasText ? 'Review' : 'Score only, no comment')}</strong>
          <span className="muted small">
            {longDate(r.date)}
            {showProperty && <> · <span className="swatch" style={{ background: colorOf(r.property) }} />{nameOf(r.property)}</>}
            {r.country && <> · {r.country}</>}
            {r.travellerType && <> · {r.travellerType}</>}
            {r.nights && <> · {r.nights} night{r.nights > 1 ? 's' : ''}</>}
          </span>
          {r.room && <span className="muted small">{r.room}</span>}
        </div>
      </div>
      {r.liked && <p className="liked"><span className="lbl">Liked</span>{r.liked}</p>}
      {r.disliked && <p className="disliked"><span className="lbl">Disliked</span>{r.disliked}</p>}
      {(r.complaints.length > 0 || r.praise.length > 0) && (
        <div className="chips">
          {r.complaints.map(k => <span key={'c' + k} className="chip neg">− {TOPIC_LABELS[k]}</span>)}
          {r.praise.map(k => <span key={'p' + k} className="chip pos">+ {TOPIC_LABELS[k]}</span>)}
        </div>
      )}
      {r.lang && r.lang !== 'en' && r.hasText && <p className="muted small">Not in English: topics may be missing for this review.</p>}
      {r.reply && (
        <div className="reply">
          <button className="link small" onClick={() => setOpen(o => !o)}>{open ? 'Hide' : 'Show'} hotel’s reply</button>
          {open && <p>{r.reply}</p>}
        </div>
      )}
    </article>
  );
}

export default function ReviewFeed({ reviews, filter, setFilter, nameOf, colorOf, showProperty }) {
  const [query, setQuery] = useState('');
  const [onlyText, setOnlyText] = useState(true);
  const [sort, setSort] = useState('newest');
  const [shown, setShown] = useState(PAGE);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = reviews.filter(r =>
      (!onlyText || r.hasText) &&
      (!filter.sentiment || r.sentiment === filter.sentiment) &&
      (!filter.topic || r.complaints.includes(filter.topic) || r.praise.includes(filter.topic)) &&
      (!q || [r.title, r.liked, r.disliked].some(t => t && t.toLowerCase().includes(q)))
    );
    if (sort === 'lowest') out = [...out].sort((a, b) => a.rating - b.rating || b.date.localeCompare(a.date));
    else if (sort === 'highest') out = [...out].sort((a, b) => b.rating - a.rating || b.date.localeCompare(a.date));
    else out = [...out].sort((a, b) => b.date.localeCompare(a.date));
    return out;
  }, [reviews, filter, query, onlyText, sort]);

  useEffect(() => setShown(PAGE), [reviews, filter, query, onlyText, sort]);

  return (
    <section className="card" id="feed">
      <div className="feed-head">
        <h2>Reviews <span className="muted">· {list.length.toLocaleString()}</span></h2>
        {(filter.topic || filter.sentiment || query) && (
          <button className="link small" onClick={() => { setFilter({ topic: '', sentiment: '' }); setQuery(''); }}>Clear filters</button>
        )}
      </div>
      <div className="feed-filters">
        <input type="search" placeholder="Search review text…" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search reviews" />
        <select value={filter.sentiment} onChange={e => setFilter(f => ({ ...f, sentiment: e.target.value }))} aria-label="Sentiment">
          <option value="">All ratings</option>
          <option value="positive">Positive (8+)</option>
          <option value="neutral">Neutral (6–7.9)</option>
          <option value="negative">Negative (below 6)</option>
        </select>
        <select value={filter.topic} onChange={e => setFilter(f => ({ ...f, topic: e.target.value }))} aria-label="Topic">
          <option value="">All topics</option>
          {TOPIC_KEYS.map(k => <option key={k} value={k}>{TOPIC_LABELS[k]}</option>)}
        </select>
        <select value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort">
          <option value="newest">Newest first</option>
          <option value="lowest">Lowest rating first</option>
          <option value="highest">Highest rating first</option>
        </select>
        <label className="check"><input type="checkbox" checked={onlyText} onChange={e => setOnlyText(e.target.checked)} /> Only reviews with comments</label>
      </div>

      {list.length === 0 && <p className="muted">No reviews match these filters.</p>}
      <div className="reviews">
        {list.slice(0, shown).map(r => <Review key={r.id} r={r} nameOf={nameOf} colorOf={colorOf} showProperty={showProperty} />)}
      </div>
      {shown < list.length && <button className="more" onClick={() => setShown(s => s + PAGE)}>Show more ({list.length - shown} left)</button>}
    </section>
  );
}
