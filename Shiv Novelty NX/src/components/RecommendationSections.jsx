import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import ProductCard from './ProductCard';
import api from '../utils/api';
import { getGuestSessionId, trackFashionEvent } from '../utils/sessionTracking';

function RecommendationRow({ section, sourceProductId }) {
  const [items, setItems] = useState(section.items || []);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const scrollRef = useRef(null);
  const trackedRef = useRef(false);

  useEffect(() => {
    setItems(section.items || []);
    setPage(1);
    setHasMore((section.items || []).length >= 8);
  }, [section.key, sourceProductId]);

  useEffect(() => {
    if (trackedRef.current || !items.length || !sourceProductId) return;
    trackedRef.current = true;
    trackFashionEvent({
      event_type: 'impression',
      source_product_id: Number(sourceProductId),
      section_key: section.key,
    });
  }, [section.key, items.length, sourceProductId]);

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const res = await api.get(`/recommendations/product/${sourceProductId}/section/${section.key}?page=${next}&limit=8`, {
        headers: { 'X-Session-Id': getGuestSessionId() },
      });
      const more = res.data?.items || [];
      if (more.length) {
        setItems(prev => {
          const existing = new Set(prev.map(i => i.id));
          return [...prev, ...more.filter(m => !existing.has(m.id))];
        });
        setPage(next);
        setHasMore(!!res.data?.has_more);
      } else {
        setHasMore(false);
      }
    } catch {
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  };

  const scroll = (dir) => {
    scrollRef.current?.scrollBy({ left: dir * 300, behavior: 'smooth' });
  };

  if (!items.length) return null;

  return (
    <section
      data-rec-section={section.key}
      style={{ paddingTop: 48, borderTop: '1px solid #ece7df', marginTop: 48 }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 24, gap: 12, flexWrap: 'wrap' }}>
        <div>
          <p style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.2em', textTransform: 'uppercase', color: '#8c6d46', marginBottom: 6 }}>
            {section.eyebrow || 'Curated Selection'}
          </p>
          <h2 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 'clamp(22px, 3vw, 32px)', fontWeight: 700, color: '#1a1a18', lineHeight: 1.15 }}>
            {section.title}
          </h2>
          {section.subtitle && (
            <p style={{ fontSize: 13, color: '#6b665e', marginTop: 4 }}>{section.subtitle}</p>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {section.view_all_link && (
            <Link
              to={section.view_all_link}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11.5,
                fontWeight: 600,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: '#1a1a18',
                textDecoration: 'none',
                borderBottom: '1.5px solid #1a1a18',
                paddingBottom: 2,
                whiteSpace: 'nowrap',
              }}
            >
              View All <ArrowRight size={12} />
            </Link>
          )}
          <button
            type="button"
            onClick={() => scroll(-1)}
            aria-label={`Scroll ${section.title} left`}
            style={{ width: 34, height: 34, borderRadius: '50%', border: '1px solid #dfd8cd', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1a1a18' }}
          >
            <ChevronLeft size={15} />
          </button>
          <button
            type="button"
            onClick={() => scroll(1)}
            aria-label={`Scroll ${section.title} right`}
            style={{ width: 34, height: 34, borderRadius: '50%', border: '1px solid #dfd8cd', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1a1a18' }}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        style={{ display: 'flex', gap: 16, overflowX: 'auto', paddingBottom: 8, scrollbarWidth: 'none' }}
      >
        {items.map(p => (
          <div
            key={`${section.key}-${p.id}`}
            onClick={() =>
              trackFashionEvent({
                event_type: 'click',
                source_product_id: Number(sourceProductId),
                target_product_id: p.id,
                section_key: section.key,
                colour_pair: p.colour_attributes?.primary_colour || '',
              })
            }
            style={{ flexShrink: 0, width: 'clamp(170px, 38vw, 232px)' }}
          >
            <ProductCard product={p} />
            {p.compatibility_score > 0 && section.key !== 'similar' && (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, padding: '0 2px', fontSize: 11, color: '#6b665e' }}>
                <span>{p.colour_attributes?.primary_colour || p.category_name}</span>
                <span style={{ fontWeight: 700, color: '#8c6d46' }}>{p.compatibility_score}% Match</span>
              </div>
            )}
          </div>
        ))}
        {hasMore && (
          <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}>
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              style={{
                padding: '12px 20px',
                borderRadius: 10,
                border: '1px solid #1a1a18',
                background: '#faf9f6',
                color: '#1a1a18',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {loadingMore ? 'Loading...' : 'Load More'}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

export default function RecommendationSections({ sections = [], sourceProductId, loading = false }) {
  if (loading) {
    return (
      <section style={{ paddingTop: 48, marginTop: 48, borderTop: '1px solid #ece7df' }}>
        <div className="skeleton" style={{ height: 28, width: 240, borderRadius: 6, marginBottom: 20 }} />
        <div style={{ display: 'flex', gap: 16, overflowX: 'hidden' }}>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton" style={{ flexShrink: 0, width: 220, aspectRatio: '3/4', borderRadius: 10 }} />
          ))}
        </div>
      </section>
    );
  }

  if (!sections.length) return null;

  return (
    <>
      {sections.map(sec => (
        <RecommendationRow key={sec.key} section={sec} sourceProductId={sourceProductId} />
      ))}
    </>
  );
}
