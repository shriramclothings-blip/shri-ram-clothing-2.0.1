import { useState, useEffect, useCallback } from 'react';
import {
  BarChart3, Sliders, Palette, Link2, Layers, BadgePercent, Plus, Trash2, Sparkles, Save, RefreshCw,
} from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const TABS = [
  { key: 'analytics',     label: 'Recommendation Analytics', icon: BarChart3 },
  { key: 'attributes',    label: 'Colour & Fashion Attributes', icon: Palette },
  { key: 'weights',       label: 'Colour Matching & Config', icon: Sliders },
  { key: 'relationships', label: 'Product Relationships', icon: Link2 },
  { key: 'outfits',       label: 'Outfit Combinations', icon: Layers },
  { key: 'discounts',     label: 'Combo Discounts', icon: BadgePercent },
];

const inp = { width: '100%', padding: '8px 11px', fontSize: 13, border: '1px solid #d1d5db', borderRadius: 8, background: '#fff', color: '#111827' };

export default function AdminRecommendationStudio() {
  const [tab, setTab] = useState('analytics');
  const [analytics, setAnalytics] = useState(null);
  const [config, setConfig] = useState(null);
  const [products, setProducts] = useState([]);
  const [relationships, setRelationships] = useState([]);
  const [outfits, setOutfits] = useState([]);
  const [discounts, setDiscounts] = useState([]);
  const [loading, setLoading] = useState(false);

  // Forms
  const [editAttrId, setEditAttrId] = useState(null);
  const [attrForm, setAttrForm] = useState({});
  const [relForm, setRelForm] = useState({ source_product_id: '', target_product_id: '', relationship_type: 'complete_look', priority: 100, notes: '' });
  const [outfitForm, setOutfitForm] = useState({ name: '', occasion: 'Smart Casual', style: 'Smart Casual', discount_type: 'percent', discount_value: 10, product_ids: [] });
  const [discForm, setDiscForm] = useState({ name: '', min_items: 2, discount_type: 'percent', discount_value: 5, priority: 10 });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [anRes, cfgRes, prodRes, relRes, outRes, discRes] = await Promise.all([
        api.get('/recommendations/admin/analytics?days=30'),
        api.get('/recommendations/admin/config'),
        api.get('/recommendations/admin/products'),
        api.get('/recommendations/admin/relationships'),
        api.get('/recommendations/admin/outfits'),
        api.get('/recommendations/admin/combo-discounts'),
      ]);
      setAnalytics(anRes.data);
      setConfig(cfgRes.data);
      setProducts(prodRes.data || []);
      setRelationships(relRes.data || []);
      setOutfits(outRes.data || []);
      setDiscounts(discRes.data || []);
    } catch {
      toast.error('Failed to load Merchandising Studio data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleAutoClassify = async () => {
    try {
      const res = await api.post('/recommendations/admin/products/auto-classify', { only_missing: false });
      toast.success(`Classified ${res.data.count} catalog products using Colour Theory!`);
      loadAll();
    } catch {
      toast.error('Auto-classification failed');
    }
  };

  const saveAttributes = async (id) => {
    try {
      await api.put(`/recommendations/admin/products/${id}/attributes`, attrForm);
      setEditAttrId(null);
      toast.success('Colour & style attributes updated');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update attributes');
    }
  };

  const saveConfig = async (e) => {
    e.preventDefault();
    try {
      await api.put('/recommendations/admin/config', config);
      toast.success('Scoring weights & PDP recommendation rules saved!');
    } catch {
      toast.error('Failed to save configuration');
    }
  };

  const createRelationship = async (e) => {
    e.preventDefault();
    try {
      await api.post('/recommendations/admin/relationships', relForm);
      setRelForm({ source_product_id: '', target_product_id: '', relationship_type: 'complete_look', priority: 100, notes: '' });
      toast.success('Priority product pairing saved!');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save relationship');
    }
  };

  const removeRelationship = async (id) => {
    await api.delete(`/recommendations/admin/relationships/${id}`);
    toast.success('Relationship removed');
    loadAll();
  };

  const createOutfit = async (e) => {
    e.preventDefault();
    try {
      await api.post('/recommendations/admin/outfits', outfitForm);
      setOutfitForm({ name: '', occasion: 'Smart Casual', style: 'Smart Casual', discount_type: 'percent', discount_value: 10, product_ids: [] });
      toast.success('Curated outfit created!');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Select at least 2 products');
    }
  };

  const deleteOutfit = async (id) => {
    await api.delete(`/recommendations/admin/outfits/${id}`);
    toast.success('Outfit deleted');
    loadAll();
  };

  const createDiscount = async (e) => {
    e.preventDefault();
    try {
      await api.post('/recommendations/admin/combo-discounts', discForm);
      setDiscForm({ name: '', min_items: 2, discount_type: 'percent', discount_value: 5, priority: 10 });
      toast.success('Combo discount rule added');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create combo rule');
    }
  };

  const deleteDiscount = async (id) => {
    await api.delete(`/recommendations/admin/combo-discounts/${id}`);
    toast.success('Combo discount deleted');
    loadAll();
  };

  const summary = analytics?.summary || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header */}
      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#111827' }}>Fashion Recommendation &amp; Merchandising Studio</h2>
          <p style={{ fontSize: 12.5, color: '#6b7280', marginTop: 2 }}>
            Manage Colour Compatibility Theory, Outfit Combos, Product Pairings, Combo Discounts, and Live Recommendation Analytics.
          </p>
        </div>
        <button type="button" onClick={loadAll} disabled={loading} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 6 }}>
        {TABS.map(t => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 7, padding: '9px 14px', borderRadius: 8, border: 'none', cursor: 'pointer',
                background: active ? '#1a1a18' : 'transparent', color: active ? '#faf9f6' : '#4b5563', fontSize: 12.5, fontWeight: 600,
              }}
            >
              <Icon size={14} color={active ? '#c9a96e' : 'currentColor'} /> {t.label}
            </button>
          );
        })}
      </div>

      {/* 1. REAL ANALYTICS TAB */}
      {tab === 'analytics' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 12 }}>
            {[
              { label: 'Rec Impressions (30d)', value: summary.impressions ?? 0 },
              { label: 'Recommendation Clicks', value: summary.clicks ?? 0 },
              { label: 'Click-Through Rate', value: `${summary.ctr_percent ?? 0}%` },
              { label: 'Outfit Views', value: summary.outfit_views ?? 0 },
              { label: 'Outfit Add-to-Cart', value: summary.outfit_add_to_cart ?? 0 },
              { label: 'Outfit Purchases', value: summary.outfit_purchases ?? 0 },
              { label: 'Outfit Conversion', value: `${summary.outfit_conversion_percent ?? 0}%` },
              { label: 'Attributed Revenue', value: `₹${Number(summary.attributed_revenue || 0).toLocaleString('en-IN')}` },
            ].map(kpi => (
              <div key={kpi.label} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 10, padding: 14 }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{kpi.label}</p>
                <p style={{ fontSize: 22, fontWeight: 800, color: '#111827', marginTop: 4 }}>{kpi.value}</p>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
            <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16 }}>
              <h3 style={{ fontSize: 14.5, fontWeight: 700, color: '#111827', marginBottom: 12 }}>Section Performance</h3>
              {(analytics?.section_performance || []).length === 0 ? (
                <p style={{ fontSize: 13, color: '#6b7280' }}>No real section events recorded yet. Open product pages to start collecting live analytics.</p>
              ) : (
                <table style={{ width: '100%', fontSize: 12.5, borderCollapse: 'collapse' }}>
                  <thead><tr style={{ borderBottom: '1px solid #e5e7eb', color: '#6b7280', textAlign: 'left' }}><th style={{ padding: '6px 0' }}>Section</th><th>Impr</th><th>Clicks</th><th>Carts</th></tr></thead>
                  <tbody>
                    {analytics.section_performance.map(s => (
                      <tr key={s.section_key} style={{ borderBottom: '1px solid #f3f4f6' }}>
                        <td style={{ padding: '8px 0', fontWeight: 600 }}>{s.section_key}</td>
                        <td>{s.impressions}</td><td>{s.clicks}</td><td>{s.add_to_cart}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16 }}>
              <h3 style={{ fontSize: 14.5, fontWeight: 700, color: '#111827', marginBottom: 12 }}>Popular Colour Combinations</h3>
              {(analytics?.popular_colour_combinations || []).length === 0 ? (
                <p style={{ fontSize: 13, color: '#6b7280' }}>No colour-pair interaction events yet.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {analytics.popular_colour_combinations.map(c => (
                    <div key={c.colour_pair} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '6px 0', borderBottom: '1px solid #f3f4f6' }}>
                      <span style={{ fontWeight: 600, color: '#111827' }}>{c.colour_pair}</span>
                      <span style={{ color: '#8c6d46', fontWeight: 700 }}>{c.engagements} engagements</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. COLOUR & FASHION ATTRIBUTES TAB */}
      {tab === 'attributes' && (
        <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>Structured Product Colour &amp; Fashion Attributes ({products.length})</h3>
            <button type="button" onClick={handleAutoClassify} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: 'none', background: '#1a1a18', color: '#faf9f6', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
              <Sparkles size={14} color="#c9a96e" /> Re-Analyze All Products (Colour Theory)
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', fontSize: 12.5, borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f9fafb', textAlign: 'left', color: '#6b7280' }}>
                  <th style={{ padding: 10 }}>Product</th>
                  <th style={{ padding: 10 }}>Primary Colour &amp; Hex</th>
                  <th style={{ padding: 10 }}>Temp</th>
                  <th style={{ padding: 10 }}>Pattern</th>
                  <th style={{ padding: 10 }}>Fabric</th>
                  <th style={{ padding: 10 }}>Style / Occasion</th>
                  <th style={{ padding: 10 }}>Edit</th>
                </tr>
              </thead>
              <tbody>
                {products.map(p => (
                  <tr key={p.id} style={{ borderTop: '1px solid #f3f4f6' }}>
                    <td style={{ padding: 10, maxWidth: 220, fontWeight: 600 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <img src={p.primary_image || '/og-image.jpg'} alt="" style={{ width: 32, height: 38, objectFit: 'cover', borderRadius: 5 }} />
                        <span>{p.title}</span>
                      </div>
                    </td>
                    {editAttrId === p.id ? (
                      <>
                        <td style={{ padding: 8 }}>
                          <div style={{ display: 'flex', gap: 4 }}>
                            <input value={attrForm.primary_colour || ''} onChange={e => setAttrForm(f => ({ ...f, primary_colour: e.target.value }))} style={{ ...inp, width: 105 }} />
                            <input type="color" value={attrForm.hex_colour || '#1B2A4A'} onChange={e => setAttrForm(f => ({ ...f, hex_colour: e.target.value }))} style={{ width: 34, height: 34, border: 'none', padding: 0 }} />
                          </div>
                        </td>
                        <td style={{ padding: 8 }}>
                          <select value={attrForm.colour_temperature || 'neutral'} onChange={e => setAttrForm(f => ({ ...f, colour_temperature: e.target.value }))} style={inp}>
                            <option value="cool">Cool</option><option value="warm">Warm</option><option value="neutral">Neutral</option>
                          </select>
                        </td>
                        <td style={{ padding: 8 }}><input value={attrForm.pattern || ''} onChange={e => setAttrForm(f => ({ ...f, pattern: e.target.value }))} style={inp} /></td>
                        <td style={{ padding: 8 }}><input value={attrForm.fabric || ''} onChange={e => setAttrForm(f => ({ ...f, fabric: e.target.value }))} style={inp} /></td>
                        <td style={{ padding: 8 }}>
                          <input value={attrForm.style || ''} onChange={e => setAttrForm(f => ({ ...f, style: e.target.value }))} placeholder="Style" style={{ ...inp, marginBottom: 4 }} />
                          <input value={attrForm.occasion || ''} onChange={e => setAttrForm(f => ({ ...f, occasion: e.target.value }))} placeholder="Occasion" style={inp} />
                        </td>
                        <td style={{ padding: 8 }}>
                          <button type="button" onClick={() => saveAttributes(p.id)} style={{ padding: '6px 10px', background: '#16a34a', color: '#fff', border: 'none', borderRadius: 6, fontSize: 11.5, fontWeight: 700, cursor: 'pointer' }}>Save</button>
                        </td>
                      </>
                    ) : (
                      <>
                        <td style={{ padding: 10 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ width: 14, height: 14, borderRadius: '50%', background: p.hex_colour || '#374151', border: '1px solid #d1d5db' }} />
                            {p.primary_colour || 'Unset'} <code style={{ fontSize: 11, color: '#6b7280' }}>{p.hex_colour}</code>
                          </span>
                        </td>
                        <td style={{ padding: 10, textTransform: 'capitalize' }}>{p.colour_temperature || '-'}</td>
                        <td style={{ padding: 10 }}>{p.pattern || '-'}</td>
                        <td style={{ padding: 10 }}>{p.fabric || '-'}</td>
                        <td style={{ padding: 10 }}>{p.style || '-'} &middot; <span style={{ color: '#6b7280' }}>{p.occasion || '-'}</span></td>
                        <td style={{ padding: 10 }}>
                          <button type="button" onClick={() => { setEditAttrId(p.id); setAttrForm(p); }} style={{ padding: '5px 10px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}>Edit</button>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. SCORING WEIGHTS & CONFIG */}
      {tab === 'weights' && config && (
        <form onSubmit={saveConfig} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div>
            <h3 style={{ fontSize: 15.5, fontWeight: 700, color: '#111827' }}>Colour Compatibility &amp; Scoring Weights</h3>
            <p style={{ fontSize: 12.5, color: '#6b7280' }}>Configure how the 0–100 recommendation score weights colour harmony, category fit, style, occasion, pattern, and browsing activity.</p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14 }}>
            {[
              { k: 'weight_colour', label: 'Colour Compatibility Weight (%)' },
              { k: 'weight_category', label: 'Category Compatibility Weight (%)' },
              { k: 'weight_style', label: 'Style Compatibility Weight (%)' },
              { k: 'weight_occasion', label: 'Occasion Compatibility Weight (%)' },
              { k: 'weight_pattern', label: 'Pattern Compatibility Weight (%)' },
              { k: 'weight_preference', label: 'Customer Preferences Weight (%)' },
              { k: 'max_sections_pdp', label: 'Max Sections on Product Page' },
              { k: 'items_per_section', label: 'Products Shown Per Section' },
            ].map(f => (
              <div key={f.k}>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>{f.label}</label>
                <input type="number" min="0" max="100" value={config[f.k] ?? 0} onChange={e => setConfig(c => ({ ...c, [f.k]: Number(e.target.value) }))} style={inp} />
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, paddingTop: 10, borderTop: '1px solid #f3f4f6' }}>
            {[
              { k: 'enable_complete_look', label: 'Enable Complete Your Look' },
              { k: 'enable_fbt', label: 'Enable Frequently Bought Together' },
              { k: 'enable_similar', label: 'Enable Similar Products' },
              { k: 'enable_recommended', label: 'Enable Recommended For You' },
              { k: 'enable_other_categories', label: 'Enable Explore Other Categories' },
              { k: 'enable_trending', label: 'Enable Trending Collections' },
              { k: 'enable_recently_viewed', label: 'Enable Recently Viewed Products' },
            ].map(t => (
              <label key={t.k} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#111827', cursor: 'pointer' }}>
                <input type="checkbox" checked={config[t.k] !== false} onChange={e => setConfig(c => ({ ...c, [t.k]: e.target.checked }))} style={{ accentColor: '#c9a96e', width: 16, height: 16 }} />
                {t.label}
              </label>
            ))}
          </div>

          <div>
            <button type="submit" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '11px 22px', borderRadius: 8, border: 'none', background: '#1a1a18', color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
              <Save size={15} color="#c9a96e" /> Save Scoring &amp; Display Rules
            </button>
          </div>
        </form>
      )}

      {/* 4. PRODUCT RELATIONSHIPS */}
      {tab === 'relationships' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <form onSubmit={createRelationship} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10, alignItems: 'end' }}>
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Primary Product</label>
              <select required value={relForm.source_product_id} onChange={e => setRelForm(f => ({ ...f, source_product_id: e.target.value }))} style={inp}>
                <option value="">Choose source product</option>
                {products.map(p => <option key={p.id} value={p.id}>#{p.id} — {p.title}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Recommended Target Product</label>
              <select required value={relForm.target_product_id} onChange={e => setRelForm(f => ({ ...f, target_product_id: e.target.value }))} style={inp}>
                <option value="">Choose target product</option>
                {products.map(p => <option key={p.id} value={p.id}>#{p.id} — {p.title}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Section / Relationship</label>
              <select value={relForm.relationship_type} onChange={e => setRelForm(f => ({ ...f, relationship_type: e.target.value }))} style={inp}>
                <option value="complete_look">Complete Your Look</option>
                <option value="fbt">Frequently Bought Together</option>
                <option value="complementary">Complementary Match</option>
                <option value="similar">Similar Style</option>
              </select>
            </div>
            <div>
              <label style={{ fontSize: 11.5, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Priority</label>
              <input type="number" value={relForm.priority} onChange={e => setRelForm(f => ({ ...f, priority: e.target.value }))} style={inp} />
            </div>
            <button type="submit" style={{ padding: '9px 14px', borderRadius: 8, border: 'none', background: '#1a1a18', color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Plus size={14} /> Pin Pairing
            </button>
          </form>

          <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 10 }}>Manual Priority Pairings ({relationships.length})</h3>
            {relationships.length === 0 ? <p style={{ fontSize: 13, color: '#6b7280' }}>No manual overrides configured yet — automatic Colour Theory &amp; Category Engine handles pairings dynamically.</p> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {relationships.map(r => (
                  <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', border: '1px solid #f3f4f6', borderRadius: 8, gap: 10, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>{r.source_title} &rarr; <strong style={{ color: '#8c6d46' }}>{r.target_title}</strong> ({r.relationship_type})</span>
                    <button type="button" onClick={() => removeRelationship(r.id)} style={{ padding: 6, borderRadius: 6, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. OUTFIT COMBINATION MANAGER */}
      {tab === 'outfits' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <form onSubmit={createOutfit} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ fontSize: 14.5, fontWeight: 700 }}>Create Curated Outfit Combination</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              <input required value={outfitForm.name} onChange={e => setOutfitForm(f => ({ ...f, name: e.target.value }))} placeholder="Outfit name (e.g. Executive Navy + Beige)" style={inp} />
              <input value={outfitForm.occasion} onChange={e => setOutfitForm(f => ({ ...f, occasion: e.target.value }))} placeholder="Occasion (Smart Casual, Formal...)" style={inp} />
              <select value={outfitForm.discount_type} onChange={e => setOutfitForm(f => ({ ...f, discount_type: e.target.value }))} style={inp}>
                <option value="percent">% Extra Outfit Discount</option><option value="fixed">₹ Flat Savings</option>
              </select>
              <input type="number" min="0" value={outfitForm.discount_value} onChange={e => setOutfitForm(f => ({ ...f, discount_value: e.target.value }))} placeholder="Discount value" style={inp} />
            </div>
            <div>
              <p style={{ fontSize: 12, fontWeight: 600, color: '#374151', marginBottom: 6 }}>Select 2 to 4 Pieces for This Outfit:</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 150, overflowY: 'auto', padding: 8, border: '1px solid #e5e7eb', borderRadius: 8 }}>
                {products.map(p => {
                  const checked = outfitForm.product_ids.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setOutfitForm(f => ({
                        ...f,
                        product_ids: checked ? f.product_ids.filter(id => id !== p.id) : [...f.product_ids, p.id],
                      }))}
                      style={{
                        padding: '5px 10px', borderRadius: 6, border: '1px solid #d1d5db', fontSize: 12, cursor: 'pointer',
                        background: checked ? '#1a1a18' : '#faf9f6', color: checked ? '#fff' : '#374151', fontWeight: checked ? 700 : 500,
                      }}
                    >
                      #{p.id} {p.title}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <button type="submit" style={{ padding: '9px 18px', borderRadius: 8, border: 'none', background: '#1a1a18', color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>Save Curated Outfit</button>
            </div>
          </form>

          <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 10 }}>Curated Outfits ({outfits.length})</h3>
            {outfits.length === 0 ? <p style={{ fontSize: 13, color: '#6b7280' }}>No manual outfits saved yet — automatic outfits generate dynamically across catalog products.</p> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {outfits.map(o => (
                  <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: 12, border: '1px solid #f3f4f6', borderRadius: 8, gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <p style={{ fontWeight: 700, fontSize: 13.5 }}>{o.name} <span style={{ color: '#8c6d46', fontSize: 12 }}>({o.occasion} &middot; -{o.discount_value}{o.discount_type === 'percent' ? '%' : ' INR'})</span></p>
                      <p style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>{(o.items || []).map(i => i.title).join(' + ')}</p>
                    </div>
                    <button type="button" onClick={() => deleteOutfit(o.id)} style={{ padding: 6, borderRadius: 6, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. COMBO DISCOUNTS */}
      {tab === 'discounts' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <form onSubmit={createDiscount} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, alignItems: 'end' }}>
            <div><label style={{ fontSize: 11.5, fontWeight: 600 }}>Rule Name</label><input required value={discForm.name} onChange={e => setDiscForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. 3-Piece Wardrobe Offer" style={inp} /></div>
            <div><label style={{ fontSize: 11.5, fontWeight: 600 }}>Min Items</label><input type="number" min="2" value={discForm.min_items} onChange={e => setDiscForm(f => ({ ...f, min_items: e.target.value }))} style={inp} /></div>
            <div><label style={{ fontSize: 11.5, fontWeight: 600 }}>Type</label><select value={discForm.discount_type} onChange={e => setDiscForm(f => ({ ...f, discount_type: e.target.value }))} style={inp}><option value="percent">Percent (%)</option><option value="fixed">Flat (INR)</option></select></div>
            <div><label style={{ fontSize: 11.5, fontWeight: 600 }}>Value</label><input type="number" min="1" value={discForm.discount_value} onChange={e => setDiscForm(f => ({ ...f, discount_value: e.target.value }))} style={inp} /></div>
            <button type="submit" style={{ padding: '9px 14px', borderRadius: 8, border: 'none', background: '#1a1a18', color: '#fff', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>Add Combo Rule</button>
          </form>

          <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16 }}>
            <h3 style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 10 }}>Active Combo Discount Tiers ({discounts.length})</h3>
            {discounts.map(d => (
              <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderBottom: '1px solid #f3f4f6' }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>{d.name} &mdash; Min {d.min_items} items &rarr; <strong style={{ color: '#15803d' }}>-{d.discount_value}{d.discount_type === 'percent' ? '%' : ' INR'}</strong></span>
                <button type="button" onClick={() => deleteDiscount(d.id)} style={{ padding: 6, borderRadius: 6, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer' }}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
