import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ShoppingCart, Heart, Star, ChevronLeft, ChevronRight, Minus, Plus, ArrowLeft, Ruler, X, ArrowRight, Sparkles, Check } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import toast from 'react-hot-toast';
import ReviewSection from '../components/ReviewSection';
import ProductCard from '../components/ProductCard';
import ShareProductButton from '../components/ShareProductButton';
import CompleteYourLook from '../components/CompleteYourLook';
import RecommendationSections from '../components/RecommendationSections';
import { getGuestSessionId, trackFashionEvent } from '../utils/sessionTracking';

const FIT_OPTIONS = ['Slim Fit', 'Regular Fit', 'Relaxed Fit', 'Oversized Fit'];

const UPPERWEAR_HOW_TO = [
  { label: 'Chest', tip: 'Measure horizontally around the fullest part of your chest under the arms.' },
  { label: 'Shoulder', tip: 'Measure straight across the back from the edge of one shoulder seam to the other.' },
  { label: 'Body Length', tip: 'Measure vertically from the highest shoulder point next to the collar down to the hem.' },
  { label: 'Sleeve Length', tip: 'Measure from the shoulder seam along the outer arm to the cuff.' },
];

const BOTTOMWEAR_HOW_TO = [
  { label: 'Waist', tip: 'Measure horizontally around your natural waistband where trousers normally sit.' },
  { label: 'Hip', tip: 'Stand with feet together and measure around the fullest part of the seat/hip.' },
  { label: 'Inseam & Outseam', tip: 'Inseam runs from the crotch seam to the ankle hem; outseam runs from waistband to hem.' },
  { label: 'Thigh & Leg Opening', tip: 'Thigh is measured 1 inch below crotch seam; leg opening is circumference at the ankle.' },
];

function formatMeasureVal(val, unit) {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (Number.isNaN(num)) return String(val);
  return unit === 'cm' ? `${(num * 2.54).toFixed(1)} cm` : `${num}"`;
}

function SizeGuideModal({ product, onClose }) {
  const [unit, setUnit] = useState('in');
  const guide = product?.size_guide;
  const isBottom = product?.size_system === 'numerical_waist' || guide?.garment_group === 'bottomwear';
  const columns = guide?.columns?.length
    ? guide.columns
    : isBottom
      ? [{ key: 'waist', label: 'Waist' }, { key: 'hip', label: 'Hip' }, { key: 'inseam', label: 'Inseam' }]
      : [{ key: 'chest', label: 'Chest' }, { key: 'shoulder', label: 'Shoulder' }, { key: 'length', label: 'Length' }];
  const rows = guide?.rows || [];
  const howTo = isBottom ? BOTTOMWEAR_HOW_TO : UPPERWEAR_HOW_TO;

  useEffect(() => {
    const fn = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', fn);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', fn); document.body.style.overflow = ''; };
  }, [onClose]);

  return (
    <div onClick={e => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.52)', zIndex: 1000, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      className="fade-in">
      <div style={{ background: '#fff', width: '100%', maxWidth: 680, maxHeight: '90vh', borderRadius: '20px 20px 0 0', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 20px', borderBottom: '1px solid #f3f4f6', flexShrink: 0, gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Ruler size={18} color="#c9a96e" />
            <span style={{ fontSize: 16, fontWeight: 700, color: '#111827' }}>{guide?.name || `${product?.category_name || 'Garment'} Size Guide`}</span>
            {product?.fit_type && (
              <span style={{ fontSize: 11, fontWeight: 600, color: '#8c6d46', background: '#faf5eb', border: '1px solid #e6d7bd', padding: '2px 8px', borderRadius: 999 }}>
                {product.fit_type}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'inline-flex', border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden' }}>
              <button type="button" onClick={() => setUnit('in')} style={{ padding: '5px 10px', fontSize: 11.5, fontWeight: 700, border: 'none', cursor: 'pointer', background: unit === 'in' ? '#111827' : '#fff', color: unit === 'in' ? '#fff' : '#374151' }}>in</button>
              <button type="button" onClick={() => setUnit('cm')} style={{ padding: '5px 10px', fontSize: 11.5, fontWeight: 700, border: 'none', cursor: 'pointer', background: unit === 'cm' ? '#111827' : '#fff', color: unit === 'cm' ? '#fff' : '#374151' }}>cm</button>
            </div>
            <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', border: 'none', background: '#f3f4f6', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#374151' }}>
              <X size={16} />
            </button>
          </div>
        </div>
        <div style={{ overflowY: 'auto', flex: 1, padding: '20px' }}>
          {rows.length > 0 ? (
            <div style={{ overflowX: 'auto', marginBottom: 22 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#111827' }}>
                    <th style={{ padding: '10px 14px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>
                      {isBottom ? 'Waist Size' : 'Size'}
                    </th>
                    {columns.map(col => (
                      <th key={col.key} style={{ padding: '10px 14px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>
                        {col.label} ({unit})
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => (
                    <tr key={`${row.size}-${i}`} style={{ background: i % 2 === 0 ? '#fff' : '#f9fafb', borderBottom: '1px solid #f3f4f6' }}>
                      <td style={{ padding: '10px 14px', fontWeight: 700, color: '#111827', fontSize: 14 }}>{row.size}</td>
                      {columns.map(col => (
                        <td key={col.key} style={{ padding: '10px 14px', color: '#374151' }}>{formatMeasureVal(row[col.key], unit)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ padding: 20, borderRadius: 10, background: '#f9fafb', fontSize: 13, color: '#6b7280', marginBottom: 20 }}>
              Detailed garment measurements for this item follow standard Shri Ram Clothings {product?.fit_type || 'Regular Fit'} specifications.
            </div>
          )}
          <div style={{ marginBottom: 18 }}>
            <p style={{ fontSize: 13, fontWeight: 700, color: '#111827', marginBottom: 10 }}>How to Measure ({isBottom ? 'Bottomwear' : 'Upperwear'})</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {howTo.map(h => (
                <div key={h.label} style={{ background: '#f9fafb', borderRadius: 10, padding: '10px 14px' }}>
                  <p style={{ fontSize: 12.5, fontWeight: 600, color: '#111827', marginBottom: 2 }}>{h.label}</p>
                  <p style={{ fontSize: 12, color: '#6b7280', lineHeight: 1.5, margin: 0 }}>{h.tip}</p>
                </div>
              ))}
            </div>
          </div>
          <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 10, padding: '10px 14px', fontSize: 12, color: '#92400e', lineHeight: 1.6 }}>
            <strong>Garment Note:</strong> {guide?.fit_note || 'Garment measurements may vary slightly by +/- 0.5 inches across fabrics. If you fall between two sizes, sizing up is recommended.'}
          </div>
        </div>
      </div>
    </div>
  );
}

function FindYourSizeModal({ product, variants, onSelectSize, onClose }) {
  const [unit, setUnit] = useState('in');
  const [heightCm, setHeightCm] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [chest, setChest] = useState('');
  const [waist, setWaist] = useState('');
  const [hip, setHip] = useState('');
  const [fitPreference, setFitPreference] = useState(product?.fit_type || 'Regular Fit');
  const [calculating, setCalculating] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const fn = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', fn);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', fn); document.body.style.overflow = ''; };
  }, [onClose]);

  const handleCalculate = async (e) => {
    e.preventDefault();
    if (!heightCm && !weightKg && !chest && !waist && !hip) {
      return toast.error('Enter at least your waist, chest, or height & weight');
    }
    setCalculating(true);
    try {
      const res = await api.post('/sizes/recommend', {
        product_id: product.id,
        height_cm: heightCm || undefined,
        weight_kg: weightKg || undefined,
        chest: chest || undefined,
        waist: waist || undefined,
        hip: hip || undefined,
        unit,
        fit_preference: fitPreference,
      });
      setResult(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to calculate size');
    } finally {
      setCalculating(false);
    }
  };

  const applyRecommended = () => {
    if (!result?.recommended_size) return;
    const match = (variants || []).find(v => String(v.size).toUpperCase() === String(result.recommended_size).toUpperCase() && v.is_available !== false && v.stock > 0);
    if (!match) return toast.error(`Size ${result.recommended_size} is currently out of stock`);
    onSelectSize(match);
    toast.success(`Selected size ${match.size}`);
    onClose();
  };

  const inpStyle = { width: '100%', padding: '9px 11px', borderRadius: 8, border: '1.5px solid #e5e7eb', fontSize: 13, color: '#111827', outline: 'none' };

  return (
    <div onClick={e => e.target === e.currentTarget && onClose()}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.52)', zIndex: 1001, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: '#fff', width: '100%', maxWidth: 500, borderRadius: 18, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,0.2)' }}
        onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid #f3f4f6' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={17} color="#c9a96e" />
            <span style={{ fontSize: 15.5, fontWeight: 700, color: '#111827' }}>Find Your Size</span>
          </div>
          <button onClick={onClose} style={{ width: 30, height: 30, borderRadius: '50%', border: 'none', background: '#f3f4f6', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><X size={15} /></button>
        </div>

        <form onSubmit={handleCalculate} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ fontSize: 12, color: '#6b7280' }}>Body measurement unit:</span>
            <div style={{ display: 'inline-flex', border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden' }}>
              <button type="button" onClick={() => setUnit('in')} style={{ padding: '4px 10px', fontSize: 11.5, fontWeight: 600, border: 'none', cursor: 'pointer', background: unit === 'in' ? '#111827' : '#fff', color: unit === 'in' ? '#fff' : '#374151' }}>Inches (in)</button>
              <button type="button" onClick={() => setUnit('cm')} style={{ padding: '4px 10px', fontSize: 11.5, fontWeight: 600, border: 'none', cursor: 'pointer', background: unit === 'cm' ? '#111827' : '#fff', color: unit === 'cm' ? '#fff' : '#374151' }}>Centimetres (cm)</button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>Height (cm)</label>
              <input type="number" value={heightCm} onChange={e => setHeightCm(e.target.value)} placeholder="e.g. 175" style={inpStyle} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>Weight (kg)</label>
              <input type="number" value={weightKg} onChange={e => setWeightKg(e.target.value)} placeholder="e.g. 72" style={inpStyle} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>Waist ({unit})</label>
              <input type="number" step="0.1" value={waist} onChange={e => setWaist(e.target.value)} placeholder={unit === 'cm' ? 'e.g. 81' : 'e.g. 32'} style={inpStyle} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>Chest ({unit})</label>
              <input type="number" step="0.1" value={chest} onChange={e => setChest(e.target.value)} placeholder={unit === 'cm' ? 'e.g. 102' : 'e.g. 40'} style={inpStyle} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>Hip ({unit}) — optional</label>
              <input type="number" step="0.1" value={hip} onChange={e => setHip(e.target.value)} placeholder={unit === 'cm' ? 'e.g. 99' : 'e.g. 39'} style={inpStyle} />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4b5563', marginBottom: 6 }}>Fit Preference</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
              {FIT_OPTIONS.map(ft => (
                <button key={ft} type="button" onClick={() => setFitPreference(ft)}
                  style={{
                    padding: '8px 10px',
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: `1.5px solid ${fitPreference === ft ? '#111827' : '#e5e7eb'}`,
                    background: fitPreference === ft ? '#111827' : '#fff',
                    color: fitPreference === ft ? '#fff' : '#374151',
                  }}>
                  {ft}
                </button>
              ))}
            </div>
          </div>

          <button type="submit" disabled={calculating} className="btn-orange" style={{ padding: '11px 16px', borderRadius: 10, fontSize: 13.5, fontWeight: 700 }}>
            {calculating ? 'Calculating...' : 'Calculate Recommended Size'}
          </button>

          {result && (
            <div style={{ background: '#faf9f6', border: '1px solid #e6d7bd', borderRadius: 12, padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <span style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.12em', color: '#8c6d46' }}>Recommended Size</span>
                  <div style={{ fontSize: 26, fontWeight: 900, color: '#111827', marginTop: 2 }}>{result.recommended_size}</div>
                </div>
                {result.is_available_now ? (
                  <button type="button" onClick={applyRecommended}
                    style={{ padding: '8px 14px', borderRadius: 8, border: 'none', background: '#111827', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Check size={13} /> Select Size {result.recommended_size}
                  </button>
                ) : (
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: '#b91c1c' }}>Currently out of stock</span>
                )}
              </div>
              <p style={{ fontSize: 12, color: '#374151', lineHeight: 1.5, marginTop: 8, marginBottom: 6 }}>{result.explanation}</p>
              <p style={{ fontSize: 11, color: '#6b7280', lineHeight: 1.45, margin: 0, borderTop: '1px solid #ece6db', paddingTop: 6 }}>
                {result.disclaimer}
              </p>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

// ─── Related Products ──────────────────────────────────────────────────────────
function RelatedProducts({ categoryId, categoryName, currentProductId, gender }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef(null);

  useEffect(() => {
    if (!categoryId) { setLoading(false); return; }
    const params = new URLSearchParams({ limit: 10 });
    if (categoryName) params.set('category', categoryName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, ''));
    if (gender) params.set('gender', gender);
    api.get(`/products?${params}`)
      .then(r => {
        const filtered = (r.data.products || []).filter(p => p.id !== parseInt(currentProductId));
        setProducts(filtered.slice(0, 10));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [categoryId, currentProductId, gender]);

  const scroll = (dir) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 280, behavior: 'smooth' });
  };

  if (!loading && !products.length) return null;

  return (
    <section style={{ padding: '64px 0 0', borderTop: '1px solid #f3f4f6', marginTop: 64 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 32, gap: 12 }}>
        <div>
          <p style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.22em', textTransform: 'uppercase', color: '#c9a96e', marginBottom: 8 }}>
            You may also like
          </p>
          <h2 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 'clamp(22px, 3vw, 34px)', fontWeight: 600, color: '#1a1a18', letterSpacing: '-0.01em' }}>
            {categoryName ? `More in ${categoryName}` : 'Similar Products'}
          </h2>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link
            to={categoryName
              ? `/shop?category=${categoryName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')}${gender ? `&gender=${gender}` : ''}`
              : '/shop'}
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 500, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#1a1a18', textDecoration: 'none', borderBottom: '1px solid #1a1a18', paddingBottom: 2, whiteSpace: 'nowrap', transition: 'color 0.2s' }}
            onMouseEnter={e => { e.currentTarget.style.color = '#c9a96e'; e.currentTarget.style.borderBottomColor = '#c9a96e'; }}
            onMouseLeave={e => { e.currentTarget.style.color = '#1a1a18'; e.currentTarget.style.borderBottomColor = '#1a1a18'; }}>
            View All <ArrowRight size={12} />
          </Link>
          <button onClick={() => scroll(-1)} style={{ width: 36, height: 36, borderRadius: '50%', border: '1.5px solid #e5e7eb', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#374151', transition: 'all 0.2s' }}
            onMouseEnter={e => { e.currentTarget.style.background = '#1a1a18'; e.currentTarget.style.color = '#fff'; e.currentTarget.style.borderColor = '#1a1a18'; }}
            onMouseLeave={e => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.color = '#374151'; e.currentTarget.style.borderColor = '#e5e7eb'; }}>
            <ChevronLeft size={16} />
          </button>
          <button onClick={() => scroll(1)} style={{ width: 36, height: 36, borderRadius: '50%', border: '1.5px solid #e5e7eb', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#374151', transition: 'all 0.2s' }}
            onMouseEnter={e => { e.currentTarget.style.background = '#1a1a18'; e.currentTarget.style.color = '#fff'; e.currentTarget.style.borderColor = '#1a1a18'; }}
            onMouseLeave={e => { e.currentTarget.style.background = '#fff'; e.currentTarget.style.color = '#374151'; e.currentTarget.style.borderColor = '#e5e7eb'; }}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Horizontal scroll row */}
      <div
        ref={scrollRef}
        style={{
          display: 'flex', gap: 16,
          overflowX: 'auto', paddingBottom: 8,
          scrollbarWidth: 'none', msOverflowStyle: 'none',
        }}>
        {loading
          ? Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="skeleton" style={{ flexShrink: 0, width: 220, aspectRatio: '3/4', borderRadius: 12 }} />
            ))
          : products.map(p => (
              <div key={p.id} style={{ flexShrink: 0, width: 'clamp(150px, 40vw, 220px)' }}>
                <ProductCard product={p} />
              </div>
            ))
        }
      </div>
    </section>
  );
}

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, fetchCart, employeePrivilege } = useAuth();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [quantity, setQuantity] = useState(1);
  const [activeImg, setActiveImg] = useState(0);
  const [wishlisted, setWishlisted] = useState(false);
  const [adding, setAdding] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const [findSizeOpen, setFindSizeOpen] = useState(false);
  const [recData, setRecData] = useState(null);
  const [recLoading, setRecLoading] = useState(true);
  const [selectedColour, setSelectedColour] = useState('');

  const loadRecommendations = (resolvedNumericId) => {
    const targetId = resolvedNumericId || id;
    setRecLoading(true);
    const sid = getGuestSessionId();
    api.get(`/recommendations/product/${targetId}`, { headers: { 'X-Session-Id': sid } })
      .then(r => setRecData(r.data))
      .catch(() => setRecData(null))
      .finally(() => setRecLoading(false));
  };

  const loadProduct = () => {
    api.get(`/products/${id}`)
      .then(r => {
        const prod = r.data;
        setProduct(prod);
        const cols = prod.colours || [];
        const vars = prod.variants || [];
        const urlCol = new URLSearchParams(window.location.search).get('colour') || new URLSearchParams(window.location.search).get('color') || '';
        const matchedCol = urlCol ? cols.find(c => c.color_name?.toLowerCase() === urlCol.toLowerCase()) : null;
        const firstInStockCol = cols.find(c => c.is_default && c.in_stock) || cols.find(c => c.in_stock) || cols.find(c => c.is_default) || cols[0];
        const initialColour = matchedCol?.color_name || firstInStockCol?.color_name || prod.colour_attributes?.primary_colour || prod.available_colours?.[0]?.name || '';
        setSelectedColour(initialColour);

        if (vars.length) {
          const colVars = cols.length && initialColour
            ? vars.filter(v => String(v.color || '').trim().toLowerCase() === initialColour.trim().toLowerCase())
            : vars;
          const poolVars = colVars.length ? colVars : (cols.length <= 1 ? vars : []);
          const firstAvail = poolVars.find(v => v.is_available !== false && Number(v.stock) > 0);
          setSelectedVariant(firstAvail || poolVars[0] || null);
        }
        if (prod?.title) {
          document.title = `${prod.title}${prod.product_code ? ` (${prod.product_code})` : ''} | Shri Ram Clothings`;
        }
        if (prod?.id) {
          loadRecommendations(prod.id);
          trackFashionEvent({ event_type: 'product_view', product_id: Number(prod.id) });
        }
      })
      .catch(() => navigate('/shop'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setLoading(true);
    setActiveImg(0);
    loadProduct();
  }, [id]);

  const variantExtraPrice = Math.round(Number(selectedVariant?.extra_price || 0));
  const baseDiscountedPrice = product?.discount_percent > 0
    ? Math.round(product.price * (1 - product.discount_percent / 100))
    : null;
  const activeMrp = Number(selectedVariant?.mrp || product?.mrp || product?.price || 0);
  const activeSell = selectedVariant?.selling_price != null && Number(selectedVariant.selling_price) > 0
    ? Number(selectedVariant.selling_price)
    : (baseDiscountedPrice !== null ? baseDiscountedPrice + variantExtraPrice : Number(product?.price || 0) + variantExtraPrice);
  const discountedPrice = activeMrp > activeSell ? activeSell : null;

  const handleSelectColour = (colName) => {
    const targetLower = String(colName || '').trim().toLowerCase();
    setSelectedColour(colName);
    setActiveImg(0);
    setQuantity(1);
    const allVars = product?.variants || [];
    const colVars = allVars.filter(
      v => String(v.color || '').trim().toLowerCase() === targetLower
    );
    const pool = colVars.length ? colVars : ((product?.colours || []).length <= 1 ? allVars : []);
    if (!pool.length) {
      setSelectedVariant(null);
      return;
    }
    const prevSize = selectedVariant?.size ? String(selectedVariant.size).trim().toUpperCase() : '';
    const sameSizeInStock = prevSize
      ? pool.find(v => String(v.size).trim().toUpperCase() === prevSize && v.is_available !== false && Number(v.stock) > 0)
      : null;
    if (sameSizeInStock) {
      setSelectedVariant(sameSizeInStock);
      return;
    }
    const firstAvail = pool.find(v => v.is_available !== false && Number(v.stock) > 0);
    const sameSizeAny = prevSize ? pool.find(v => String(v.size).trim().toUpperCase() === prevSize) : null;
    setSelectedVariant(firstAvail || sameSizeAny || pool[0] || null);
  };

  const handleSelectSizeOrSwitchColour = (sizeStr, currentColourVar, fallbackOtherVar) => {
    if (currentColourVar && currentColourVar.is_available !== false && Number(currentColourVar.stock) > 0) {
      setSelectedVariant(currentColourVar);
      setQuantity(1);
      return;
    }
    if (fallbackOtherVar && fallbackOtherVar.color) {
      setSelectedColour(fallbackOtherVar.color);
      setActiveImg(0);
      setSelectedVariant(fallbackOtherVar);
      setQuantity(1);
      toast.success(`Switched to ${fallbackOtherVar.color} (${sizeStr} in stock)`, { duration: 2200 });
    }
  };

  const handleAddToCart = async () => {
    if (!user) return toast.error('Please login to add to cart');
    if (!selectedVariant) return toast.error('Please select an available size');
    if (selectedVariant.is_available === false) return toast.error('Selected size is currently unavailable');
    if (selectedVariant.stock < 1) return toast.error('Out of stock');
    setAdding(true);
    try {
      await api.post('/cart', {
        product_id: product.id,
        variant_id: selectedVariant.id,
        quantity,
        selected_colour: selectedVariant.color || selectedColour || undefined,
      });
      await fetchCart();
      trackFashionEvent({ event_type: 'cart_add', product_id: product.id });
      toast.success('Added to cart!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add to cart');
    } finally { setAdding(false); }
  };

  const handleBuyNow = async () => {
    if (!user) return toast.error('Please login to continue');
    if (!selectedVariant || selectedVariant.is_available === false || selectedVariant.stock < 1) {
      return toast.error('Please select an in-stock colour and size');
    }
    await handleAddToCart();
    navigate('/cart');
  };

  const handleWishlist = async () => {
    if (!user) return toast.error('Please login');
    try {
      const res = await api.post('/users/wishlist', { product_id: product.id });
      setWishlisted(res.data.wishlisted);
      if (res.data.wishlisted) trackFashionEvent({ event_type: 'wishlist_add', product_id: product.id });
      toast.success(res.data.wishlisted ? 'Added to wishlist' : 'Removed from wishlist');
    } catch { toast.error('Failed'); }
  };

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff' }}>
      <div className="spinner" />
    </div>
  );

  if (!product) return null;

  const allImages = product.images || [];
  const colorFilteredImages = selectedColour
    ? allImages.filter(img => img.color_name && img.color_name.trim().toLowerCase() === selectedColour.trim().toLowerCase())
    : [];
  const images = colorFilteredImages.length
    ? colorFilteredImages
    : (allImages.length ? allImages : [{ image_url: 'https://placehold.co/600x700/f5f5f5/999?text=No+Image' }]);

  const hasMultiColours = (product.colours || []).length > 0;
  const allVariants = product.variants || [];
  const displayedVariants = hasMultiColours && selectedColour
    ? (() => {
        const matches = allVariants.filter(
          v => String(v.color || '').trim().toLowerCase() === selectedColour.trim().toLowerCase()
        );
        return matches.length ? matches : ((product.colours || []).length <= 1 ? allVariants : []);
      })()
    : allVariants;

  // Build ordered union of all sizes across every colour so out-of-stock/other-colour sizes stay transparent
  const sizeRowsForSelector = (() => {
    if (!hasMultiColours) {
      return displayedVariants.map(v => ({
        size: v.size,
        currentVar: v,
        otherAvailVars: [],
        totalColoursAvail: (v.is_available !== false && Number(v.stock) > 0) ? 1 : 0,
      }));
    }
    const orderedSizes = [];
    const seenSz = new Set();
    const sourceOrder = Array.isArray(product.size_summary) && product.size_summary.length
      ? product.size_summary.map(s => s.size)
      : allVariants.map(v => v.size);
    for (const rawSz of sourceOrder) {
      const k = String(rawSz || '').trim().toUpperCase();
      if (!k || seenSz.has(k)) continue;
      seenSz.add(k);
      orderedSizes.push(rawSz);
    }
    return orderedSizes.map(sz => {
      const szUpper = String(sz).trim().toUpperCase();
      const currentVar = displayedVariants.find(v => String(v.size || '').trim().toUpperCase() === szUpper) || null;
      const allForSize = allVariants.filter(v => String(v.size || '').trim().toUpperCase() === szUpper);
      const allAvailForSize = allForSize.filter(v => v.is_available !== false && Number(v.stock) > 0);
      const otherAvailVars = allAvailForSize.filter(
        v => String(v.color || '').trim().toLowerCase() !== String(selectedColour || '').trim().toLowerCase()
      );
      return {
        size: sz,
        currentVar,
        otherAvailVars,
        totalColoursAvail: allAvailForSize.length,
      };
    });
  })();

  return (
    <div style={{ minHeight: '100vh', background: '#fff' }}>
      <div className="wrap" style={{ paddingTop: 'clamp(16px, 3vw, 32px)', paddingBottom: 'clamp(32px, 5vw, 64px)' }}>

        {/* Breadcrumb */}
        <nav style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#9ca3af', marginBottom: 28 }}>
          <button onClick={() => navigate('/shop')}
            style={{ display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', fontSize: 12, fontWeight: 500, padding: 0 }}>
            <ArrowLeft size={13} /> Shop
          </button>
          <span>/</span>
          {product.category_name && <><span>{product.category_name}</span><span>/</span></>}
          <span style={{ color: '#374151', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}>{product.title}</span>
        </nav>

        {/* Main grid */}
        <div className="product-grid">

          {/* Images */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ position: 'relative', background: '#f9fafb', borderRadius: 16, overflow: 'hidden', aspectRatio: '4/5' }}>
              <img
                src={images[activeImg]?.image_url}
                alt={`${product.title}${product.category_name ? ` - ${product.category_name}` : ''} | Shri Ram Clothings${activeImg > 0 ? ` (Photo ${activeImg + 1})` : ''}`}
                title={`${product.title} — Shri Ram Clothings`}
                decoding="async"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', transition: 'opacity 0.3s' }}
              />
              {images.length > 1 && (
                <>
                  <button onClick={() => setActiveImg(i => (i - 1 + images.length) % images.length)}
                    style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', width: 36, height: 36, borderRadius: '50%', background: 'rgba(255,255,255,0.9)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.12)' }}>
                    <ChevronLeft size={18} />
                  </button>
                  <button onClick={() => setActiveImg(i => (i + 1) % images.length)}
                    style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', width: 36, height: 36, borderRadius: '50%', background: 'rgba(255,255,255,0.9)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 2px 8px rgba(0,0,0,0.12)' }}>
                    <ChevronRight size={18} />
                  </button>
                </>
              )}
              {product.discount_percent > 0 && (
                <span style={{ position: 'absolute', top: 14, left: 14, background: '#c9a96e', color: '#fff', fontSize: 11, fontWeight: 700, padding: '4px 10px', borderRadius: 6 }}>
                  -{product.discount_percent}% OFF
                </span>
              )}
              {images.length > 1 && (
                <div style={{ position: 'absolute', bottom: 14, left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 6 }}>
                  {images.map((_, i) => (
                    <button key={i} onClick={() => setActiveImg(i)}
                      style={{ width: i === activeImg ? 20 : 6, height: 6, borderRadius: 3, background: i === activeImg ? '#c9a96e' : 'rgba(255,255,255,0.6)', border: 'none', cursor: 'pointer', padding: 0, transition: 'all 0.25s' }} />
                  ))}
                </div>
              )}
            </div>
            {images.length > 1 && (
              <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
                {images.map((img, i) => (
                  <button key={i} onClick={() => setActiveImg(i)}
                    style={{ flexShrink: 0, width: 64, height: 76, borderRadius: 10, overflow: 'hidden', border: `2px solid ${activeImg === i ? '#c9a96e' : 'transparent'}`, cursor: 'pointer', padding: 0, background: 'none', transition: 'border-color 0.2s' }}>
                    <img src={img.image_url} alt={`${product.title} view ${i + 1} | Shri Ram Clothings`} title={`${product.title} - View ${i + 1}`} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Info */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                {product.category_name ? (
                  <p style={{ fontSize: 11, fontWeight: 700, color: '#c9a96e', textTransform: 'uppercase', letterSpacing: '0.1em', margin: 0 }}>{product.category_name}</p>
                ) : <span />}
                {product.product_code && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(product.product_code).then(() => toast.success(`Copied Product ID: ${product.product_code}`)).catch(() => {});
                    }}
                    title="Click to copy Unique Product ID"
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      padding: '3px 9px', borderRadius: 6,
                      background: '#faf9f6', border: '1px solid #e6e0d8',
                      fontSize: 11, fontWeight: 700, fontFamily: 'monospace', color: '#4b5563', cursor: 'pointer',
                    }}
                  >
                    ID: {product.product_code}
                  </button>
                )}
              </div>
              <h1 className="font-display" style={{ fontSize: 'clamp(22px, 3vw, 30px)', fontWeight: 900, color: '#111827', lineHeight: 1.2, marginBottom: 12 }}>{product.title}</h1>
              {product.avg_rating > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                  <div style={{ display: 'flex', gap: 2 }}>
                    {[1,2,3,4,5].map(i => (
                      <Star key={i} size={14} style={{ color: i <= Math.round(product.avg_rating) ? '#facc15' : '#e5e7eb', fill: i <= Math.round(product.avg_rating) ? '#facc15' : '#e5e7eb' }} />
                    ))}
                  </div>
                  <span style={{ fontSize: 13, color: '#6b7280' }}>{product.avg_rating} &middot; {product.review_count} reviews</span>
                </div>
              )}
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 30, fontWeight: 900, color: '#111827' }}>
                  ₹{activeSell.toLocaleString('en-IN')}
                </span>
                {discountedPrice !== null && (
                  <>
                    <span style={{ fontSize: 18, color: '#9ca3af', textDecoration: 'line-through', fontWeight: 400 }}>
                      ₹{activeMrp.toLocaleString('en-IN')}
                    </span>
                    <span style={{ fontSize: 12, fontWeight: 700, color: '#16a34a', background: '#f0fdf4', padding: '3px 8px', borderRadius: 20 }}>
                      Save ₹{(activeMrp - activeSell).toLocaleString('en-IN')}
                    </span>
                  </>
                )}
              </div>
              {employeePrivilege?.eligible && (() => {
                const empPct = Number(employeePrivilege.discount_percent ?? 20);
                const empSpecial = Math.round(Number(activeSell || 0) * (1 - empPct / 100));
                const empSave = Math.max(0, Number(activeSell || 0) - empSpecial);
                return Number(activeSell) > 0 ? (
                  <div style={{
                    marginTop: 10, padding: '10px 14px', borderRadius: 12,
                    background: 'linear-gradient(135deg, #112239 0%, #1d3557 100%)',
                    color: '#fff', border: '1px solid rgba(201,169,110,0.45)',
                    display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8,
                  }}>
                    <div>
                      <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#E6D5BE' }}>
                        Your Exclusive Employee Benefit ({empPct}% OFF)
                      </div>
                      <div style={{ fontSize: 18, fontWeight: 900, marginTop: 2 }}>
                        Employee Price: ₹{empSpecial.toLocaleString('en-IN')}
                      </div>
                    </div>
                    <span style={{ fontSize: 11.5, fontWeight: 700, padding: '4px 10px', borderRadius: 99, background: 'rgba(34,197,94,0.2)', color: '#86efac', border: '1px solid rgba(134,239,172,0.4)' }}>
                      You Save ₹{empSave.toLocaleString('en-IN')}
                    </span>
                  </div>
                ) : null;
              })()}
            </div>

            {product.colour_attributes && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '10px 12px', background: '#faf9f6', border: '1px solid #ece7df', borderRadius: 10 }}>
                <span style={{ width: 16, height: 16, borderRadius: '50%', background: selectedVariant?.color_hex || (product.colours || []).find(c => c.color_name?.toLowerCase() === selectedColour?.toLowerCase())?.color_hex || product.colour_attributes.hex_colour || '#18181B', border: '1px solid rgba(0,0,0,0.18)', flexShrink: 0 }} />
                <span style={{ fontSize: 12, fontWeight: 600, color: '#1a1a18' }}>{selectedColour || product.colour_attributes.primary_colour}</span>
                {product.colour_attributes.pattern && <span style={{ fontSize: 11, color: '#6b665e', background: '#fff', border: '1px solid #e6e0d8', padding: '2px 8px', borderRadius: 6 }}>{product.colour_attributes.pattern}</span>}
                {product.colour_attributes.fabric && <span style={{ fontSize: 11, color: '#6b665e', background: '#fff', border: '1px solid #e6e0d8', padding: '2px 8px', borderRadius: 6 }}>{product.colour_attributes.fabric}</span>}
                {product.colour_attributes.style && <span style={{ fontSize: 11, color: '#8c6d46', background: '#fff', border: '1px solid #e6e0d8', padding: '2px 8px', borderRadius: 6, fontWeight: 600 }}>{product.colour_attributes.style}</span>}
              </div>
            )}

            {/* Interactive Colour Swatch Selector */}
            {(product.colours || []).length > 0 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: '#111827', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                    Colour: <span style={{ color: '#8c6d46', fontWeight: 600, textTransform: 'none' }}>{selectedColour}</span>
                  </p>
                  <span style={{ fontSize: 11.5, color: '#6b7280' }}>{product.colours.length} colour{product.colours.length > 1 ? 's' : ''} available</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {product.colours.map((col) => {
                    const isSelected = String(col.color_name || '').trim().toLowerCase() === String(selectedColour || '').trim().toLowerCase();
                    const noStock = !col.in_stock;
                    const activeSizeUpper = selectedVariant?.size ? String(selectedVariant.size).trim().toUpperCase() : '';
                    const sizeMatchInCol = activeSizeUpper
                      ? (col.variants || []).find(v => String(v.size || '').trim().toUpperCase() === activeSizeUpper)
                      : null;
                    const sizeAvailInCol = sizeMatchInCol ? (sizeMatchInCol.is_available !== false && Number(sizeMatchInCol.stock) > 0) : null;
                    return (
                      <button
                        key={col.id || col.color_name}
                        type="button"
                        onClick={() => handleSelectColour(col.color_name)}
                        title={
                          noStock
                            ? `${col.color_name} (Out of Stock)`
                            : activeSizeUpper
                              ? (sizeAvailInCol
                                  ? `${col.color_name} — ${sizeMatchInCol.stock} left in ${activeSizeUpper}`
                                  : `${col.color_name} — Out in ${activeSizeUpper} (${col.total_stock} left in other sizes)`)
                              : `${col.color_name} (${col.total_stock} left)`
                        }
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: col.primary_image ? '4px 10px 4px 4px' : '7px 12px',
                          borderRadius: 10,
                          border: isSelected ? '2px solid #111827' : '1.5px solid #e5e7eb',
                          background: isSelected ? '#faf9f6' : noStock ? '#f9fafb' : '#fff',
                          cursor: 'pointer',
                          opacity: noStock && !isSelected ? 0.55 : 1,
                          transition: 'all 0.16s ease',
                        }}
                      >
                        {col.primary_image ? (
                          <img
                            src={col.primary_image}
                            alt={col.color_name}
                            style={{ width: 28, height: 34, borderRadius: 6, objectFit: 'cover', border: '1px solid #e5e7eb' }}
                          />
                        ) : (
                          <span style={{ width: 18, height: 18, borderRadius: '50%', background: col.color_hex || '#18181B', border: '1px solid rgba(0,0,0,0.2)' }} />
                        )}
                        <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.15 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: isSelected ? 700 : 500, color: '#111827', textDecoration: noStock ? 'line-through' : 'none' }}>
                            <span style={{ width: 10, height: 10, borderRadius: '50%', background: col.color_hex || '#18181B', border: '1px solid rgba(0,0,0,0.18)', flexShrink: 0 }} />
                            {col.color_name}
                          </span>
                          {noStock ? (
                            <span style={{ fontSize: 9.5, fontWeight: 700, color: '#b91c1c', marginTop: 2 }}>Sold out</span>
                          ) : activeSizeUpper && sizeAvailInCol === false && !isSelected ? (
                            <span style={{ fontSize: 9.5, fontWeight: 600, color: '#9ca3af', marginTop: 2 }}>No {activeSizeUpper}</span>
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div style={{ height: 1, background: '#f3f4f6' }} />

            {sizeRowsForSelector.length > 0 && (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <p style={{ fontSize: 13, fontWeight: 700, color: '#111827', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
                      {product.size_system === 'numerical_waist' ? 'Select Waist Size' : 'Select Size'}
                    </p>
                    {selectedVariant ? (
                      <span style={{ fontSize: 11.5, color: (selectedVariant.is_available !== false && selectedVariant.stock > 0) ? '#15803d' : '#b91c1c', fontWeight: 600 }}>
                        {selectedVariant.is_available === false ? 'Unavailable' : selectedVariant.stock > 0 ? `${selectedVariant.stock} in stock` : 'Out of stock'}
                      </span>
                    ) : hasMultiColours && selectedColour ? (
                      <span style={{ fontSize: 11.5, color: '#b91c1c', fontWeight: 600 }}>Out of stock in {selectedColour}</span>
                    ) : null}
                    {hasMultiColours && selectedVariant && (() => {
                      const activeRow = sizeRowsForSelector.find(r => String(r.size).toUpperCase() === String(selectedVariant.size).toUpperCase());
                      if (!activeRow || product.colours.length <= 1) return null;
                      return (
                        <span style={{ fontSize: 11, color: '#6b7280', background: '#f3f4f6', padding: '2px 7px', borderRadius: 999 }}>
                          {activeRow.totalColoursAvail}/{product.colours.length} colour{product.colours.length > 1 ? 's' : ''} in {selectedVariant.size}
                        </span>
                      );
                    })()}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                    <button type="button" onClick={() => setFindSizeOpen(true)}
                      style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: '#111827', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 6, cursor: 'pointer', padding: '4px 9px' }}>
                      <Sparkles size={12} color="#c9a96e" /> Find Your Size
                    </button>
                    <button type="button" onClick={() => setSizeGuideOpen(true)}
                      style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: '#c9a96e', background: 'none', border: 'none', cursor: 'pointer', padding: 0, textDecoration: 'underline', textUnderlineOffset: 3 }}>
                      <Ruler size={13} /> Size Guide
                    </button>
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {sizeRowsForSelector.map(({ size, currentVar, otherAvailVars, totalColoursAvail }) => {
                    const inSelectedColour = Boolean(currentVar && currentVar.is_available !== false && Number(currentVar.stock) > 0);
                    const availInOtherColour = !inSelectedColour && otherAvailVars.length > 0;
                    const totallyOutEverywhere = !inSelectedColour && !availInOtherColour;
                    const isSelected = Boolean(currentVar && selectedVariant?.id === currentVar.id);
                    const otherFirst = otherAvailVars[0] || null;
                    return (
                      <button
                        key={currentVar?.id || `sz-${size}`}
                        type="button"
                        onClick={() => handleSelectSizeOrSwitchColour(size, currentVar, otherFirst)}
                        disabled={totallyOutEverywhere}
                        title={
                          inSelectedColour
                            ? `${size} — ${currentVar.stock} in stock (${selectedColour || 'Standard'})`
                            : availInOtherColour
                              ? `Out in ${selectedColour} — available in ${otherAvailVars.map(o => o.color).join(', ')}. Click to switch.`
                              : `Out of stock in all colours`
                        }
                        style={{
                          position: 'relative',
                          minWidth: 54,
                          height: 48,
                          padding: '0 12px',
                          borderRadius: 10,
                          border: isSelected
                            ? '2px solid #111827'
                            : availInOtherColour
                              ? '1.5px dashed #d97706'
                              : totallyOutEverywhere
                                ? '1.5px solid #f3f4f6'
                                : '1.5px solid #e5e7eb',
                          background: isSelected ? '#111827' : availInOtherColour ? '#fffbeb' : totallyOutEverywhere ? '#f9fafb' : '#fff',
                          color: isSelected ? '#fff' : availInOtherColour ? '#92400e' : totallyOutEverywhere ? '#9ca3af' : '#374151',
                          textDecoration: totallyOutEverywhere ? 'line-through' : 'none',
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: totallyOutEverywhere ? 'not-allowed' : 'pointer',
                          transition: 'all 0.15s',
                          display: 'inline-flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          lineHeight: 1.1,
                        }}
                      >
                        <span>{size}</span>
                        {availInOtherColour && (
                          <span style={{ fontSize: 8.5, fontWeight: 700, color: '#b45309', marginTop: 2 }}>
                            {otherAvailVars.length === 1 ? otherFirst.color : `${otherAvailVars.length} cols`}
                          </span>
                        )}
                        {inSelectedColour && currentVar.stock < 5 && currentVar.stock > 0 && (
                          <span style={{ position: 'absolute', top: -6, right: -6, width: 16, height: 16, background: '#c9a96e', color: '#fff', fontSize: 8, fontWeight: 700, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{currentVar.stock}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <p style={{ fontSize: 13, fontWeight: 600, color: '#111827', marginBottom: 10 }}>Quantity</p>
              <div style={{ display: 'inline-flex', alignItems: 'center', border: '1.5px solid #e5e7eb', borderRadius: 10, overflow: 'hidden' }}>
                <button onClick={() => setQuantity(q => Math.max(1, q - 1))} style={{ width: 42, height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', cursor: 'pointer', borderRight: '1px solid #e5e7eb', color: '#374151' }}><Minus size={15} /></button>
                <span style={{ width: 48, textAlign: 'center', fontSize: 14, fontWeight: 600, color: '#111827' }}>{quantity}</span>
                <button onClick={() => setQuantity(q => Math.min(selectedVariant?.stock || 10, q + 1))} style={{ width: 42, height: 42, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', cursor: 'pointer', borderLeft: '1px solid #e5e7eb', color: '#374151' }}><Plus size={15} /></button>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button onClick={handleAddToCart} disabled={adding || !selectedVariant || selectedVariant?.is_available === false || selectedVariant?.stock < 1} className="btn-outline"
                style={{ flex: '1 1 120px', padding: '14px 12px', borderRadius: 12, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: (adding || !selectedVariant || selectedVariant?.is_available === false || selectedVariant?.stock < 1) ? 0.4 : 1, minHeight: 48 }}>
                <ShoppingCart size={16} /> {adding ? 'Adding...' : 'Add to Cart'}
              </button>
              <button onClick={handleBuyNow} disabled={!selectedVariant || selectedVariant?.is_available === false || selectedVariant?.stock < 1} className="btn-orange"
                style={{ flex: '1 1 120px', padding: '14px 12px', borderRadius: 12, fontSize: 13, minHeight: 48, opacity: (!selectedVariant || selectedVariant?.is_available === false || selectedVariant?.stock < 1) ? 0.4 : 1 }}>
                Buy Now
              </button>
              <div style={{ display: 'flex', gap: 10 }}>
                <button onClick={handleWishlist}
                  style={{ width: 48, height: 48, borderRadius: 12, border: `2px solid ${wishlisted ? '#fca5a5' : '#e5e7eb'}`, background: wishlisted ? '#fef2f2' : '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all 0.2s' }}>
                  <Heart size={18} color={wishlisted ? '#ef4444' : '#9ca3af'} fill={wishlisted ? '#ef4444' : 'none'} />
                </button>
                <ShareProductButton product={product} />
              </div>
            </div>

            {product.description && (
              <div style={{ borderTop: '1px solid #f3f4f6', paddingTop: 18 }}>
                <p style={{ fontSize: 13, fontWeight: 600, color: '#111827', marginBottom: 8 }}>Description</p>
                <p style={{ fontSize: 13, color: '#6b7280', lineHeight: 1.7 }}>{product.description}</p>
              </div>
            )}

            {/* Seller Info Card — shown only when product has an external seller */}
            {product.seller_brand && (
              <div style={{ borderTop: '1px solid #f3f4f6', paddingTop: 18 }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 10 }}>Sold by</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', background: '#f8fafc', borderRadius: 12, border: '1px solid #e5e7eb' }}>
                  {/* Logo / Avatar */}
                  <div style={{ width: 44, height: 44, borderRadius: 10, background: '#1a1a18', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, overflow: 'hidden' }}>
                    {product.seller_logo
                      ? <img src={product.seller_logo} alt={product.seller_brand} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      : <span style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontWeight: 600, fontSize: 18, color: '#c9a96e', letterSpacing: '0.05em' }}>
                          {(product.seller_brand || product.seller_name || 'S')[0].toUpperCase()}
                        </span>
                    }
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {product.seller_brand}
                    </div>
                    {product.seller_total_products > 0 && (
                      <div style={{ fontSize: 12, color: '#6b7280', marginTop: 1 }}>
                        {product.seller_total_products} product{product.seller_total_products !== 1 ? 's' : ''} on Shri Ram Clothings
                      </div>
                    )}
                    {product.seller_description && (
                      <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {product.seller_description}
                      </div>
                    )}
                  </div>
                  <div style={{ flexShrink: 0 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '4px 10px', borderRadius: 999, background: '#dcfce7', fontSize: 10, fontWeight: 700, color: '#15803d' }}>
                      ✓ Verified
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Complete Your Look Outfit Builder */}
        {recData?.complete_look && (
          <CompleteYourLook
            product={recData.product || product}
            completeLookData={recData.complete_look}
            primaryVariantId={selectedVariant?.id || null}
            onCartUpdated={fetchCart}
            user={user}
          />
        )}

        {/* Multi-Section Fashion Recommendation Discovery */}
        <RecommendationSections
          sections={recData?.sections || []}
          sourceProductId={id}
          loading={recLoading}
        />

        <ReviewSection
          productId={id}
          reviews={product.reviews || []}
          avgRating={product.avg_rating}
          reviewCount={parseInt(product.review_count) || 0}
          onRefresh={loadProduct}
        />

        {!recLoading && !recData?.sections?.length && (
          <RelatedProducts
            categoryId={product.category_id}
            categoryName={product.category_name}
            currentProductId={id}
            gender={product.gender}
          />
        )}

      </div>

      {sizeGuideOpen && <SizeGuideModal product={product} onClose={() => setSizeGuideOpen(false)} />}
      {findSizeOpen && (
        <FindYourSizeModal
          product={product}
          variants={displayedVariants}
          onSelectSize={(v) => setSelectedVariant(v)}
          onClose={() => setFindSizeOpen(false)}
        />
      )}
    </div>
  );
}
