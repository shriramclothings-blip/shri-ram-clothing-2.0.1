import { useState, useEffect } from 'react';
import { Ruler, Plus, Copy, Pencil, Trash2, Check, Layers, ArrowRight } from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const inp = {
  width: '100%',
  padding: '8px 11px',
  fontSize: 13,
  border: '1.5px solid #e5e7eb',
  borderRadius: 8,
  outline: 'none',
  fontFamily: 'inherit',
  color: '#111827',
  background: '#fff',
};

const SYSTEM_LABELS = {
  no_size: 'No Size (Direct Purchase)',
  free_size: 'Free Size / Adjustable',
  standard_size: 'Standard Size',
  bangle_size: 'Bangle Size (Indian 2.2–2.12)',
  ring_size: 'Ring Size (Indian 6–22)',
  bracelet_size: 'Bracelet Size',
  necklace_length: 'Necklace Length',
  belt_size: 'Belt Length (Inches)',
  watch_size: 'Watch Case Diameter (mm)',
  custom: 'Custom Size',
};

const UPPERWEAR_COLS = [
  { key: 'diameter_in', label: 'Inner Diameter (in)' },
  { key: 'diameter_mm', label: 'Inner Diameter (mm)' },
  { key: 'circumference_in', label: 'Circumference (in)' },
];

const BOTTOMWEAR_COLS = [
  { key: 'waist_in', label: 'Waist (in)' },
  { key: 'waist_cm', label: 'Waist (cm)' },
  { key: 'total_length_in', label: 'Length to Center Hole (in)' },
];

export default function AdminSizeTemplates() {
  const [tab, setTab] = useState('templates');
  const [templates, setTemplates] = useState([]);
  const [guides, setGuides] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  // Template form state
  const [showTplForm, setShowTplForm] = useState(false);
  const [editingTpl, setEditingTpl] = useState(null);
  const [tplForm, setTplForm] = useState({
    name: '',
    size_system: 'bangle_size',
    garment_group: 'bangles',
    category_slug: 'bangles',
    sizesText: '2.2, 2.4, 2.6, 2.8, 2.10',
    default_guide_id: '',
    description: '',
    is_active: true,
  });

  // Assign modal
  const [assignTpl, setAssignTpl] = useState(null);
  const [assignProductId, setAssignProductId] = useState('');
  const [assignDefaultStock, setAssignDefaultStock] = useState(10);

  // Guide form state
  const [showGuideForm, setShowGuideForm] = useState(false);
  const [editingGuide, setEditingGuide] = useState(null);
  const [guideForm, setGuideForm] = useState({
    name: '',
    category_slug: 'bangles',
    garment_group: 'bangles',
    size_system: 'bangle_size',
    fit_note: 'Measure across the inside of a well-fitting bangle.',
    columns: UPPERWEAR_COLS,
    rows: [
      { size: '2.2', diameter_in: 2.125, diameter_mm: 54.0, circumference_in: 6.68 },
      { size: '2.4', diameter_in: 2.25, diameter_mm: 57.2, circumference_in: 7.07 },
      { size: '2.6', diameter_in: 2.375, diameter_mm: 60.3, circumference_in: 7.46 },
      { size: '2.8', diameter_in: 2.5, diameter_mm: 63.5, circumference_in: 7.85 },
    ],
  });
  const [previewUnit, setPreviewUnit] = useState('in');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [tRes, gRes, pRes] = await Promise.all([
        api.get('/sizes/admin/templates'),
        api.get('/sizes/admin/guides'),
        api.get('/admin/products?limit=100'),
      ]);
      setTemplates(tRes.data || []);
      setGuides(gRes.data || []);
      setProducts(pRes.data?.products || []);
    } catch {
      toast.error('Failed to load size management data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  // ── Template handlers ────────────────────────────────────────────────────────
  const openCreateTpl = () => {
    setEditingTpl(null);
    setTplForm({
      name: '',
      size_system: 'bangle_size',
      garment_group: 'bangles',
      category_slug: 'bangles',
      sizesText: '2.2, 2.4, 2.6, 2.8, 2.10',
      default_guide_id: guides[0]?.id ? String(guides[0].id) : '',
      description: '',
      is_active: true,
    });
    setShowTplForm(true);
  };

  const openEditTpl = (t) => {
    setEditingTpl(t);
    setTplForm({
      name: t.name || '',
      size_system: t.size_system || 'letter',
      garment_group: t.garment_group || 'upperwear',
      category_slug: t.category_slug || '',
      sizesText: Array.isArray(t.sizes) ? t.sizes.join(', ') : '',
      default_guide_id: t.default_guide_id ? String(t.default_guide_id) : '',
      description: t.description || '',
      is_active: t.is_active !== false,
    });
    setShowTplForm(true);
  };

  const saveTpl = async (e) => {
    e.preventDefault();
    const sizes = tplForm.sizesText.split(',').map(s => s.trim()).filter(Boolean);
    if (!sizes.length) return toast.error('Enter at least one size');
    const payload = {
      name: tplForm.name,
      size_system: tplForm.size_system,
      garment_group: tplForm.garment_group,
      category_slug: tplForm.category_slug || null,
      sizes,
      default_guide_id: tplForm.default_guide_id ? Number(tplForm.default_guide_id) : null,
      description: tplForm.description || null,
      is_active: tplForm.is_active,
    };
    try {
      if (editingTpl) {
        await api.put(`/sizes/admin/templates/${editingTpl.id}`, payload);
        toast.success('Size template updated');
      } else {
        await api.post('/sizes/admin/templates', payload);
        toast.success('Size template created');
      }
      setShowTplForm(false);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save template');
    }
  };

  const duplicateTpl = async (id) => {
    try {
      await api.post(`/sizes/admin/templates/${id}/duplicate`);
      toast.success('Template duplicated');
      loadAll();
    } catch { toast.error('Duplicate failed'); }
  };

  const deleteTpl = async (id) => {
    if (!confirm('Delete this size template? Products keep their existing variants.')) return;
    try {
      await api.delete(`/sizes/admin/templates/${id}`);
      toast.success('Template deleted');
      loadAll();
    } catch { toast.error('Delete failed'); }
  };

  const handleAssignTemplate = async (e) => {
    e.preventDefault();
    if (!assignTpl || !assignProductId) return toast.error('Select a product');
    try {
      await api.post(`/sizes/admin/product/${assignProductId}/apply-template`, {
        template_id: assignTpl.id,
        default_stock: Number(assignDefaultStock || 0),
      });
      toast.success(`Template "${assignTpl.name}" assigned to product`);
      setAssignTpl(null);
      setAssignProductId('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Assignment failed');
    }
  };

  // ── Guide handlers ───────────────────────────────────────────────────────────
  const openCreateGuide = () => {
    setEditingGuide(null);
    setGuideForm({
      name: '',
      category_slug: '',
      garment_group: 'bottomwear',
      size_system: 'numerical_waist',
      fit_note: 'Measurements are actual garment specs in inches. Select one size up for a relaxed fit.',
      columns: BOTTOMWEAR_COLS,
      rows: [
        { size: '28', waist: 28, hip: 36, inseam: 31, outseam: 41, thigh: 21, leg_opening: 13.5 },
        { size: '30', waist: 30, hip: 38, inseam: 31, outseam: 41.5, thigh: 22, leg_opening: 14 },
        { size: '32', waist: 32, hip: 40, inseam: 32, outseam: 42, thigh: 23, leg_opening: 14.5 },
        { size: '34', waist: 34, hip: 42, inseam: 32, outseam: 42.5, thigh: 24, leg_opening: 15 },
      ],
    });
    setShowGuideForm(true);
  };

  const openEditGuide = (g) => {
    setEditingGuide(g);
    setGuideForm({
      name: g.name || '',
      category_slug: g.category_slug || '',
      garment_group: g.garment_group || 'upperwear',
      size_system: g.size_system || 'letter',
      fit_note: g.fit_note || '',
      columns: Array.isArray(g.columns) && g.columns.length ? g.columns : UPPERWEAR_COLS,
      rows: Array.isArray(g.rows) ? g.rows : [],
    });
    setShowGuideForm(true);
  };

  const saveGuide = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        name: guideForm.name,
        category_slug: guideForm.category_slug || null,
        garment_group: guideForm.garment_group,
        size_system: guideForm.size_system,
        unit: 'in',
        columns: guideForm.columns,
        rows: guideForm.rows,
        fit_note: guideForm.fit_note || null,
      };
      if (editingGuide) {
        await api.put(`/sizes/admin/guides/${editingGuide.id}`, payload);
        toast.success('Size guide updated');
      } else {
        await api.post('/sizes/admin/guides', payload);
        toast.success('Size guide created');
      }
      setShowGuideForm(false);
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save size guide');
    }
  };

  const duplicateGuide = async (id) => {
    try {
      await api.post(`/sizes/admin/guides/${id}/duplicate`);
      toast.success('Size guide duplicated');
      loadAll();
    } catch { toast.error('Duplicate failed'); }
  };

  const deleteGuide = async (id) => {
    if (!confirm('Delete this size guide?')) return;
    try {
      await api.delete(`/sizes/admin/guides/${id}`);
      toast.success('Size guide deleted');
      loadAll();
    } catch { toast.error('Delete failed'); }
  };

  const formatMeasurement = (val) => {
    const n = Number(val);
    if (!n || Number.isNaN(n)) return '—';
    return previewUnit === 'cm' ? (n * 2.54).toFixed(1) : n;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#111827', display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
            <Ruler size={19} color="#b45309" /> Size Templates & Measurement Guides
          </h2>
          <p style={{ fontSize: 12.5, color: '#6b7280', marginTop: 4 }}>
            Manage letter, numerical waist, and custom size templates plus category measurement charts (inches & centimetres).
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            onClick={() => setTab('templates')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              fontSize: 12.5,
              fontWeight: 600,
              border: '1px solid',
              cursor: 'pointer',
              background: tab === 'templates' ? '#111827' : '#fff',
              color: tab === 'templates' ? '#fff' : '#374151',
              borderColor: tab === 'templates' ? '#111827' : '#e5e7eb',
            }}
          >
            Size Templates ({templates.length})
          </button>
          <button
            onClick={() => setTab('guides')}
            style={{
              padding: '8px 16px',
              borderRadius: 8,
              fontSize: 12.5,
              fontWeight: 600,
              border: '1px solid',
              cursor: 'pointer',
              background: tab === 'guides' ? '#111827' : '#fff',
              color: tab === 'guides' ? '#fff' : '#374151',
              borderColor: tab === 'guides' ? '#111827' : '#e5e7eb',
            }}
          >
            Measurement Guides ({guides.length})
          </button>
        </div>
      </div>

      {/* Assign Template Drawer */}
      {assignTpl && (
        <form onSubmit={handleAssignTemplate} style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#92400e', marginBottom: 10 }}>
            Assign "{assignTpl.name}" ({(assignTpl.sizes || []).join(', ')}) to a Product
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <select value={assignProductId} onChange={e => setAssignProductId(e.target.value)} style={{ ...inp, flex: 1, minWidth: 220 }}>
              <option value="">Select Product...</option>
              {products.map(p => <option key={p.id} value={p.id}>#{p.id} — {p.title} ({p.category_name || 'Uncategorized'})</option>)}
            </select>
            <input type="number" min="0" value={assignDefaultStock} onChange={e => setAssignDefaultStock(e.target.value)} placeholder="Default stock" style={{ ...inp, width: 130 }} />
            <button type="submit" className="btn-orange" style={{ padding: '8px 16px', borderRadius: 8, fontSize: 12.5 }}>
              Apply Template
            </button>
            <button type="button" onClick={() => setAssignTpl(null)} style={{ padding: '8px 14px', borderRadius: 8, fontSize: 12.5, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* TAB 1: SIZE TEMPLATES */}
      {tab === 'templates' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button onClick={openCreateTpl} className="btn-orange" style={{ padding: '8px 16px', borderRadius: 9, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Plus size={14} /> New Size Template
            </button>
          </div>

          {showTplForm && (
            <form onSubmit={saveTpl} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>
                {editingTpl ? `Edit Template: ${editingTpl.name}` : 'Create Size Template'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 600, color: '#4b5563', display: 'block', marginBottom: 4 }}>Template Name *</label>
                  <input required value={tplForm.name} onChange={e => setTplForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Men's Slim Jeans" style={inp} />
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 600, color: '#4b5563', display: 'block', marginBottom: 4 }}>Size System</label>
                  <select value={tplForm.size_system} onChange={e => setTplForm(p => ({ ...p, size_system: e.target.value }))} style={inp}>
                    <option value="letter">Letter Sizes (XS–XXXXL)</option>
                    <option value="numerical_waist">Numerical Waist (26–46)</option>
                    <option value="custom">Custom / Free Size</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 600, color: '#4b5563', display: 'block', marginBottom: 4 }}>Garment Group</label>
                  <select value={tplForm.garment_group} onChange={e => setTplForm(p => ({ ...p, garment_group: e.target.value }))} style={inp}>
                    <option value="upperwear">Upperwear</option>
                    <option value="bottomwear">Bottomwear</option>
                    <option value="traditional">Traditional Wear</option>
                    <option value="general">General / Free Size</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 600, color: '#4b5563', display: 'block', marginBottom: 4 }}>Default Size Guide</label>
                  <select value={tplForm.default_guide_id} onChange={e => setTplForm(p => ({ ...p, default_guide_id: e.target.value }))} style={inp}>
                    <option value="">None</option>
                    {guides.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#4b5563', display: 'block', marginBottom: 4 }}>Sizes (comma-separated) *</label>
                <input required value={tplForm.sizesText} onChange={e => setTplForm(p => ({ ...p, sizesText: e.target.value }))} placeholder="28, 30, 32, 34, 36, 38, 40" style={inp} />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#4b5563', display: 'block', marginBottom: 4 }}>Description</label>
                <input value={tplForm.description} onChange={e => setTplForm(p => ({ ...p, description: e.target.value }))} placeholder="Optional note for merchandisers" style={inp} />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn-orange" style={{ padding: '8px 18px', borderRadius: 8, fontSize: 12.5 }}>Save Template</button>
                <button type="button" onClick={() => setShowTplForm(false)} style={{ padding: '8px 16px', borderRadius: 8, fontSize: 12.5, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>Cancel</button>
              </div>
            </form>
          )}

          {loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: '#6b7280', fontSize: 13 }}>Loading size templates...</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))', gap: 14 }}>
              {templates.map(t => (
                <div key={t.id} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <h3 style={{ fontSize: 14, fontWeight: 700, color: '#111827', margin: 0 }}>{t.name}</h3>
                        <span style={{ display: 'inline-block', marginTop: 4, fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: t.size_system === 'numerical_waist' ? '#eff6ff' : t.size_system === 'custom' ? '#f3f4f6' : '#fef3c7', color: t.size_system === 'numerical_waist' ? '#1d4ed8' : t.size_system === 'custom' ? '#374151' : '#92400e' }}>
                          {SYSTEM_LABELS[t.size_system] || t.size_system}
                        </span>
                      </div>
                      <Layers size={15} color="#9ca3af" />
                    </div>
                    {t.description && <p style={{ fontSize: 12, color: '#6b7280', margin: '8px 0 0' }}>{t.description}</p>}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 10 }}>
                      {(t.sizes || []).map(sz => (
                        <span key={sz} style={{ fontSize: 11.5, fontWeight: 600, border: '1px solid #e5e7eb', borderRadius: 6, padding: '3px 8px', background: '#f9fafb', color: '#111827' }}>
                          {sz}
                        </span>
                      ))}
                    </div>
                    {t.guide_name && (
                      <div style={{ fontSize: 11, color: '#6b7280', marginTop: 8 }}>
                        Default Guide: <strong style={{ color: '#374151' }}>{t.guide_name}</strong>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid #f3f4f6', paddingTop: 10, gap: 6 }}>
                    <button type="button" onClick={() => setAssignTpl(t)}
                      style={{ fontSize: 11.5, fontWeight: 600, color: '#92400e', background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 7, padding: '5px 10px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Assign <ArrowRight size={11} />
                    </button>
                    <div style={{ display: 'flex', gap: 4 }}>
                      <button type="button" onClick={() => openEditTpl(t)} title="Edit" style={{ padding: 6, borderRadius: 7, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', color: '#374151' }}><Pencil size={13} /></button>
                      <button type="button" onClick={() => duplicateTpl(t.id)} title="Duplicate" style={{ padding: 6, borderRadius: 7, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', color: '#374151' }}><Copy size={13} /></button>
                      <button type="button" onClick={() => deleteTpl(t.id)} title="Delete" style={{ padding: 6, borderRadius: 7, border: '1px solid #fee2e2', background: '#fef2f2', cursor: 'pointer', color: '#dc2626' }}><Trash2 size={13} /></button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* TAB 2: MEASUREMENT GUIDES */}
      {tab === 'guides' && (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'inline-flex', border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden', background: '#fff' }}>
              <button type="button" onClick={() => setPreviewUnit('in')} style={{ padding: '6px 12px', fontSize: 12, fontWeight: 600, border: 'none', cursor: 'pointer', background: previewUnit === 'in' ? '#111827' : '#fff', color: previewUnit === 'in' ? '#fff' : '#374151' }}>Inches (in)</button>
              <button type="button" onClick={() => setPreviewUnit('cm')} style={{ padding: '6px 12px', fontSize: 12, fontWeight: 600, border: 'none', cursor: 'pointer', background: previewUnit === 'cm' ? '#111827' : '#fff', color: previewUnit === 'cm' ? '#fff' : '#374151' }}>Centimetres (cm)</button>
            </div>
            <button onClick={openCreateGuide} className="btn-orange" style={{ padding: '8px 16px', borderRadius: 9, fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Plus size={14} /> New Measurement Guide
            </button>
          </div>

          {showGuideForm && (
            <form onSubmit={saveGuide} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 14, padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>
                {editingGuide ? `Edit Size Guide: ${editingGuide.name}` : 'Create Measurement Guide (values in inches)'}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 600, color: '#4b5563', display: 'block', marginBottom: 4 }}>Guide Name *</label>
                  <input required value={guideForm.name} onChange={e => setGuideForm(p => ({ ...p, name: e.target.value }))} placeholder="e.g. Men Slim Denim Guide" style={inp} />
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 600, color: '#4b5563', display: 'block', marginBottom: 4 }}>Garment Group</label>
                  <select
                    value={guideForm.garment_group}
                    onChange={e => {
                      const grp = e.target.value;
                      setGuideForm(p => ({
                        ...p,
                        garment_group: grp,
                        size_system: grp === 'bottomwear' ? 'numerical_waist' : 'letter',
                        columns: grp === 'bottomwear' ? BOTTOMWEAR_COLS : UPPERWEAR_COLS,
                      }));
                    }}
                    style={inp}
                  >
                    <option value="upperwear">Upperwear (Chest, Shoulder, Length, Sleeve)</option>
                    <option value="bottomwear">Bottomwear (Waist, Hip, Inseam, Outseam, Thigh, Leg Opening)</option>
                    <option value="traditional">Traditional Wear</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 600, color: '#4b5563', display: 'block', marginBottom: 4 }}>Fit Note</label>
                  <input value={guideForm.fit_note} onChange={e => setGuideForm(p => ({ ...p, fit_note: e.target.value }))} placeholder="Fit explanation shown on product page" style={inp} />
                </div>
              </div>

              <div style={{ overflowX: 'auto', border: '1px solid #e5e7eb', borderRadius: 10 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb', textAlign: 'left' }}>
                      <th style={{ padding: '8px 10px' }}>Size</th>
                      {guideForm.columns.map(col => (
                        <th key={col.key} style={{ padding: '8px 10px' }}>{col.label} (in)</th>
                      ))}
                      <th style={{ padding: '8px 8px', width: 50 }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {guideForm.rows.map((row, rIdx) => (
                      <tr key={rIdx} style={{ borderBottom: '1px solid #f3f4f6' }}>
                        <td style={{ padding: '6px 8px' }}>
                          <input value={row.size || ''} onChange={e => setGuideForm(p => ({ ...p, rows: p.rows.map((rw, idx) => idx === rIdx ? { ...rw, size: e.target.value } : rw) }))} style={{ ...inp, width: 70, padding: '5px 8px', fontWeight: 700 }} />
                        </td>
                        {guideForm.columns.map(col => (
                          <td key={col.key} style={{ padding: '6px 8px' }}>
                            <input
                              type="number"
                              step="0.1"
                              value={row[col.key] ?? ''}
                              onChange={e => setGuideForm(p => ({
                                ...p,
                                rows: p.rows.map((rw, idx) => idx === rIdx ? { ...rw, [col.key]: e.target.value === '' ? '' : Number(e.target.value) } : rw),
                              }))}
                              style={{ ...inp, width: 80, padding: '5px 8px' }}
                            />
                          </td>
                        ))}
                        <td style={{ padding: '6px 8px' }}>
                          <button type="button" onClick={() => setGuideForm(p => ({ ...p, rows: p.rows.filter((_, idx) => idx !== rIdx) }))} style={{ border: 'none', background: 'none', color: '#ef4444', cursor: 'pointer' }}><Trash2 size={13} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <button type="button" onClick={() => setGuideForm(p => ({ ...p, rows: [...p.rows, { size: '' }] }))}
                  style={{ fontSize: 12, fontWeight: 600, padding: '6px 12px', borderRadius: 7, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>
                  + Add Measurement Row
                </button>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="submit" className="btn-orange" style={{ padding: '8px 18px', borderRadius: 8, fontSize: 12.5 }}><Check size={13} style={{ marginRight: 4, verticalAlign: -2 }} /> Save Guide</button>
                  <button type="button" onClick={() => setShowGuideForm(false)} style={{ padding: '8px 16px', borderRadius: 8, fontSize: 12.5, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>Cancel</button>
                </div>
              </div>
            </form>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {guides.map(g => (
              <div key={g.id} style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
                  <div>
                    <h3 style={{ fontSize: 14.5, fontWeight: 700, color: '#111827', margin: 0 }}>{g.name}</h3>
                    <div style={{ fontSize: 11.5, color: '#6b7280', marginTop: 2 }}>
                      Group: <strong>{g.garment_group}</strong> · System: <strong>{SYSTEM_LABELS[g.size_system] || g.size_system}</strong>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" onClick={() => openEditGuide(g)} style={{ fontSize: 11.5, fontWeight: 600, padding: '6px 10px', borderRadius: 7, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}><Pencil size={12} /> Edit</button>
                    <button type="button" onClick={() => duplicateGuide(g.id)} style={{ fontSize: 11.5, fontWeight: 600, padding: '6px 10px', borderRadius: 7, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}><Copy size={12} /> Duplicate</button>
                    <button type="button" onClick={() => deleteGuide(g.id)} style={{ padding: 6, borderRadius: 7, border: '1px solid #fee2e2', background: '#fef2f2', cursor: 'pointer', color: '#dc2626' }}><Trash2 size={13} /></button>
                  </div>
                </div>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb', textAlign: 'left' }}>
                        <th style={{ padding: '7px 10px' }}>Size</th>
                        {(g.columns || []).map(col => (
                          <th key={col.key} style={{ padding: '7px 10px' }}>{col.label} ({previewUnit})</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(g.rows || []).map((row, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #f3f4f6' }}>
                          <td style={{ padding: '7px 10px', fontWeight: 700, color: '#111827' }}>{row.size}</td>
                          {(g.columns || []).map(col => (
                            <td key={col.key} style={{ padding: '7px 10px', color: '#4b5563' }}>{formatMeasurement(row[col.key])}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {g.fit_note && <p style={{ fontSize: 11.5, color: '#6b7280', marginTop: 8, marginBottom: 0 }}>{g.fit_note}</p>}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
