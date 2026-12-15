import { useState, useEffect } from 'react';
import {
  Plus, Trash2, Eye, EyeOff, AlertTriangle, Info, Layers,
  FolderPlus, ToggleLeft, ToggleRight, Compass, ShoppingBag,
} from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import { useSiteSettings } from '../../context/SiteSettingsContext';

const inp = {
  width: '100%', padding: '9px 12px', fontSize: 13,
  border: '1.5px solid #e5e7eb', borderRadius: 8, outline: 'none',
  fontFamily: 'inherit', color: '#111827', background: '#fff', boxSizing: 'border-box',
};

const toSlug = (s = '') =>
  String(s).toLowerCase().trim().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 64);

const BLANK_SEGMENT = {
  label: '',
  slug: '',
  tagline: '',
  description: '',
  image_url: '/og-image.jpg',
  enabled: true,
  show_in_nav: true,
  show_on_home: true,
  sort_order: 10,
};

const BLANK_CATEGORY = {
  name: '',
  slug: '',
  gender: 'men',
  sort_order: 0,
};

const PRESET_IMAGES = [
  { label: 'Official Brand Card', url: '/og-image.jpg' },
  { label: 'Official Logo Light', url: '/logo-light.png' },
  { label: 'Official Badge', url: '/logo.png' },
];

function ToggleSwitch({ checked, onChange, label, sublabel, badgeText, accent = '#16a34a', disabled }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        width: '100%', padding: '16px 18px',
        background: checked ? '#f0fdf4' : '#f9fafb',
        border: `1.5px solid ${checked ? '#bbf7d0' : '#e5e7eb'}`,
        borderRadius: 12, cursor: disabled ? 'wait' : 'pointer', textAlign: 'left', transition: 'all 0.2s',
      }}
    >
      <div style={{ flex: 1, paddingRight: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>{label}</span>
          {badgeText && (
            <span style={{
              fontSize: 10, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
              padding: '2px 8px', borderRadius: 100,
              background: checked ? '#dcfce7' : '#e5e7eb',
              color: checked ? '#15803d' : '#4b5563',
            }}>
              {badgeText}
            </span>
          )}
        </div>
        {sublabel && <div style={{ fontSize: 12, color: '#6b7280', lineHeight: 1.5 }}>{sublabel}</div>}
      </div>
      <div style={{
        position: 'relative', width: 50, height: 28, borderRadius: 14, flexShrink: 0,
        background: checked ? accent : '#cbd5e1', transition: 'background 0.25s',
      }}>
        <div style={{
          position: 'absolute', top: 3, left: checked ? 25 : 3,
          width: 22, height: 22, borderRadius: '50%', background: '#fff',
          boxShadow: '0 1px 4px rgba(0,0,0,0.25)', transition: 'left 0.25s',
        }} />
      </div>
    </button>
  );
}

export default function AdminCategorySettings() {
  const { fetchSettings } = useSiteSettings();
  const [catSettings, setCatSettings] = useState({
    men_enabled: true,
    women_enabled: true,
    segments: [],
    custom_categories: [],
  });
  const [dbCategories, setDbCategories] = useState([]);
  const [catFilter, setCatFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showSegForm, setShowSegForm] = useState(false);
  const [newSeg, setNewSeg] = useState(BLANK_SEGMENT);

  const [showCatForm, setShowCatForm] = useState(false);
  const [newCat, setNewCat] = useState(BLANK_CATEGORY);
  const [creatingCat, setCreatingCat] = useState(false);

  const loadAll = async () => {
    try {
      const [settingsRes, catsRes] = await Promise.all([
        api.get('/homepage/admin/category-settings'),
        api.get('/admin/categories').catch(() => ({ data: [] })),
      ]);
      const data = settingsRes.data || {};
      setCatSettings({
        men_enabled: true,
        women_enabled: true,
        segments: [],
        custom_categories: [],
        ...data,
      });
      setDbCategories(Array.isArray(catsRes.data) ? catsRes.data : []);
    } catch {
      toast.error('Failed to load category settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadAll(); }, []);

  const persistSettings = async (nextPayload, msg = 'Storefront visibility updated and published live!') => {
    setSaving(true);
    try {
      const res = await api.put('/homepage/admin/category-settings', nextPayload);
      const saved = res.data?.data || nextPayload;
      setCatSettings(saved);
      await fetchSettings();
      toast.success(msg);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save category settings');
    } finally {
      setSaving(false);
    }
  };

  const toggleCore = (key, val) => {
    const label = key === 'men_enabled' ? "Men's Collection" : "Women's Collection";
    persistSettings(
      { ...catSettings, [key]: val },
      `${label} turned ${val ? 'ON' : 'OFF'} across the entire store.`
    );
  };

  const addSegment = () => {
    if (!newSeg.label.trim()) return toast.error('Segment display name is required');
    const slug = toSlug(newSeg.slug || newSeg.label);
    if (!slug) return toast.error('Enter a valid segment slug');
    const existing = catSettings.segments || [];
    if (existing.some(s => s.slug === slug)) {
      return toast.error('A segment with this slug already exists');
    }
    const created = {
      ...newSeg,
      key: slug,
      slug,
      label: newSeg.label.trim(),
      tagline: newSeg.tagline.trim() || `${newSeg.label.trim()} Collection`,
      description: newSeg.description.trim() || `Explore curated ${newSeg.label.trim()} fashion at Shri Ram Clothings.`,
      image_url: newSeg.image_url.trim() || '/og-image.jpg',
      is_core: false,
      sort_order: Number(newSeg.sort_order) || existing.length + 1,
    };
    persistSettings(
      { ...catSettings, segments: [...existing, created] },
      `Segment "${created.label}" added and activated!`
    );
    setNewSeg(BLANK_SEGMENT);
    setShowSegForm(false);
  };

  const toggleSegmentFlag = (slug, field) => {
    const updated = (catSettings.segments || []).map(s =>
      s.slug === slug ? { ...s, [field]: !s[field] } : s
    );
    const next = { ...catSettings, segments: updated };
    if (slug === 'men' && field === 'enabled') next.men_enabled = !catSettings.men_enabled;
    if (slug === 'women' && field === 'enabled') next.women_enabled = !catSettings.women_enabled;
    persistSettings(next, 'Segment visibility updated!');
  };

  const removeSegment = (slug) => {
    const updated = (catSettings.segments || []).filter(s => s.slug !== slug || s.is_core);
    persistSettings({ ...catSettings, segments: updated }, 'Custom segment removed.');
  };

  const createDbCategory = async (e) => {
    e.preventDefault();
    if (!newCat.name.trim()) return toast.error('Category name is required');
    const slug = toSlug(newCat.slug || newCat.name);
    if (!slug) return toast.error('Valid category slug is required');

    setCreatingCat(true);
    try {
      const fd = new FormData();
      fd.append('name', newCat.name.trim());
      fd.append('slug', slug);
      fd.append('sort_order', String(newCat.sort_order || 0));
      if (newCat.gender && newCat.gender !== 'unisex') {
        fd.append('gender', newCat.gender);
      } else if (newCat.gender === 'unisex') {
        fd.append('gender', 'unisex');
      }
      await api.post('/admin/categories', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success(`Category "${newCat.name.trim()}" created!`);
      setNewCat(BLANK_CATEGORY);
      setShowCatForm(false);
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create category');
    } finally {
      setCreatingCat(false);
    }
  };

  const toggleDbCategoryActive = async (cat) => {
    try {
      await api.put(`/admin/categories/${cat.id}`, { is_active: !cat.is_active });
      setDbCategories(prev => prev.map(c => c.id === cat.id ? { ...c, is_active: !c.is_active } : c));
      toast.success(`${cat.name} ${!cat.is_active ? 'enabled' : 'hidden'}`);
    } catch {
      toast.error('Failed to update category status');
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {[1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 72, borderRadius: 12 }} />)}
      </div>
    );
  }

  const allSegments = catSettings.segments || [];
  const customSegments = allSegments.filter(s => !s.is_core);
  const bothDisabled = !catSettings.men_enabled && !catSettings.women_enabled && customSegments.every(s => !s.enabled);

  const visibleDbCategories = dbCategories.filter(c => {
    if (catFilter === 'all') return true;
    if (catFilter === 'general') return !c.gender || c.gender === 'unisex';
    return String(c.gender || '').toLowerCase() === catFilter;
  });

  const menCatCount = dbCategories.filter(c => c.gender === 'men' && c.is_active).length;
  const womenCatCount = dbCategories.filter(c => c.gender === 'women' && c.is_active).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* Info Banner */}
      <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 12, padding: '14px 18px', display: 'flex', gap: 12 }}>
        <Info size={18} color="#2563eb" style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#1d4ed8', marginBottom: 4 }}>
            Global Storefront Category &amp; Segment Controls
          </div>
          <div style={{ fontSize: 12, color: '#1e40af', lineHeight: 1.65 }}>
            Turn <strong>Men</strong> or <strong>Women</strong> OFF to completely remove every link, banner, homepage section, shop filter, footer link, and catalog product for that collection across the entire store. Turn it ON anytime to restore everything instantly. Use <strong>Storefront Segments</strong> and <strong>Product Categories</strong> below to create new verticals or expand catalog options.
          </div>
        </div>
      </div>

      {bothDisabled && (
        <div style={{ background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 12, padding: '14px 18px', display: 'flex', gap: 12 }}>
          <AlertTriangle size={18} color="#d97706" style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ fontSize: 13, color: '#92400e', lineHeight: 1.6 }}>
            <strong>All collection segments are currently OFF.</strong> Enable at least Men, Women, or an active Custom Segment so customers can browse products on the storefront.
          </div>
        </div>
      )}

      {/* 1. Core Collections Toggle */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #f3f4f6', padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>Core Collection Visibility (Site-Wide)</div>
            <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 2 }}>
              Master switches controlling Navbar, Hero, Homepage Sections, Shop Catalog, Search, Sitemaps &amp; Footer.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, fontSize: 11, fontWeight: 600 }}>
            <span style={{ padding: '4px 10px', borderRadius: 100, background: '#f0fdf4', color: '#15803d' }}>
              {menCatCount} Men Categories Active
            </span>
            <span style={{ padding: '4px 10px', borderRadius: 100, background: '#fdf2f8', color: '#be185d' }}>
              {womenCatCount} Women Categories Active
            </span>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 12 }}>
          <ToggleSwitch
            checked={catSettings.men_enabled}
            onChange={v => toggleCore('men_enabled', v)}
            disabled={saving}
            accent="#16a34a"
            label="Men's Collection"
            badgeText={catSettings.men_enabled ? 'ON — Visible Everywhere' : 'OFF — Hidden Site-Wide'}
            sublabel={catSettings.men_enabled
              ? "All Men's mega-menu options, homepage banners, featured sections, shop filters & products are visible."
              : "All Men's buttons, links, banners & products are completely hidden from customers while safely kept in DB."}
          />
          <ToggleSwitch
            checked={catSettings.women_enabled}
            onChange={v => toggleCore('women_enabled', v)}
            disabled={saving}
            accent="#16a34a"
            label="Women's Collection"
            badgeText={catSettings.women_enabled ? 'ON — Visible Everywhere' : 'OFF — Hidden Site-Wide'}
            sublabel={catSettings.women_enabled
              ? "All Women's & Kurti sections, mega-menu options, banners, shop filters & products are visible."
              : "All Women's & Kurti buttons, links, banners & products are completely hidden from customers while safely kept in DB."}
          />
        </div>
      </div>

      {/* 2. Storefront Segments */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #f3f4f6', padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 700, color: '#111827' }}>
              <Layers size={16} color="#c9a96e" /> Storefront Segments
            </div>
            <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 2 }}>
              Add new business verticals or curated segments (e.g. Kids Wear, Footwear, Festive Edit, Winter Collection, Accessories).
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSegForm(f => !f)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 10, border: 'none', cursor: 'pointer', background: '#1a1a18', color: '#faf9f6', fontSize: 12.5, fontWeight: 600 }}
          >
            <Plus size={14} /> Add Different Segment
          </button>
        </div>

        {showSegForm && (
          <div style={{ background: '#f9fafb', borderRadius: 12, border: '1.5px solid #e5e7eb', padding: 16, marginBottom: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#111827' }}>Create New Storefront Segment</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Segment Name *</label>
                <input
                  value={newSeg.label}
                  onChange={e => setNewSeg(p => ({ ...p, label: e.target.value, slug: toSlug(e.target.value) }))}
                  placeholder="e.g. Kids Wear, Footwear, Festive Edit"
                  style={inp}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Segment Code / Slug *</label>
                <input
                  value={newSeg.slug}
                  onChange={e => setNewSeg(p => ({ ...p, slug: toSlug(e.target.value) }))}
                  placeholder="e.g. kids-wear"
                  style={{ ...inp, fontFamily: 'monospace' }}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Headline Tagline</label>
                <input
                  value={newSeg.tagline}
                  onChange={e => setNewSeg(p => ({ ...p, tagline: e.target.value }))}
                  placeholder="e.g. Comfort & Style for Young Ones"
                  style={inp}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Card Image URL</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    value={newSeg.image_url}
                    onChange={e => setNewSeg(p => ({ ...p, image_url: e.target.value }))}
                    placeholder="/og-image.jpg"
                    style={inp}
                  />
                  <select
                    value={PRESET_IMAGES.some(i => i.url === newSeg.image_url) ? newSeg.image_url : ''}
                    onChange={e => e.target.value && setNewSeg(p => ({ ...p, image_url: e.target.value }))}
                    style={{ ...inp, width: 130, flexShrink: 0 }}
                  >
                    <option value="">Presets</option>
                    {PRESET_IMAGES.map(i => <option key={i.url} value={i.url}>{i.label}</option>)}
                  </select>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#374151', cursor: 'pointer' }}>
                <input type="checkbox" checked={newSeg.show_in_nav} onChange={e => setNewSeg(p => ({ ...p, show_in_nav: e.target.checked }))} style={{ accentColor: '#c9a96e' }} />
                Show in Top Navbar
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#374151', cursor: 'pointer' }}>
                <input type="checkbox" checked={newSeg.show_on_home} onChange={e => setNewSeg(p => ({ ...p, show_on_home: e.target.checked }))} style={{ accentColor: '#c9a96e' }} />
                Show Card &amp; Feed on Homepage
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#374151', cursor: 'pointer' }}>
                <input type="checkbox" checked={newSeg.enabled} onChange={e => setNewSeg(p => ({ ...p, enabled: e.target.checked }))} style={{ accentColor: '#c9a96e' }} />
                Active Immediately
              </label>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" onClick={addSegment} disabled={saving}
                style={{ padding: '9px 20px', borderRadius: 9, border: 'none', cursor: 'pointer', background: '#c9a96e', color: '#1a1a18', fontSize: 13, fontWeight: 700 }}>
                {saving ? 'Saving...' : 'Save Segment'}
              </button>
              <button type="button" onClick={() => { setShowSegForm(false); setNewSeg(BLANK_SEGMENT); }}
                style={{ padding: '9px 18px', borderRadius: 9, border: '1.5px solid #e5e7eb', cursor: 'pointer', background: '#fff', color: '#374151', fontSize: 13 }}>
                Cancel
              </button>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {allSegments.map(seg => (
            <div key={seg.slug} style={{
              display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap',
              padding: '12px 14px', borderRadius: 10,
              background: seg.enabled ? '#fff' : '#f9fafb',
              border: `1.5px solid ${seg.enabled ? '#e5e7eb' : '#e5e7eb'}`,
              opacity: seg.enabled ? 1 : 0.72,
            }}>
              <img
                src={seg.image_url && !String(seg.image_url).includes('/images/cat-') ? seg.image_url : '/og-image.jpg'}
                alt={seg.label}
                style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover', flexShrink: 0, background: '#141412' }}
              />
              <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: '#111827' }}>{seg.label}</span>
                  <code style={{ fontSize: 11, color: '#6b7280', background: '#f3f4f6', padding: '1px 6px', borderRadius: 4 }}>
                    /shop?gender={seg.slug}
                  </code>
                  {seg.is_core && (
                    <span style={{ fontSize: 10, fontWeight: 700, color: '#8c6d46', background: '#fef3c7', padding: '2px 7px', borderRadius: 100 }}>
                      Core
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 11.5, color: '#6b7280', marginTop: 2 }}>{seg.tagline || seg.description}</div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => toggleSegmentFlag(seg.slug, 'show_in_nav')}
                  title="Toggle visibility in navigation bar"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 8,
                    border: '1px solid #e5e7eb', cursor: 'pointer', fontSize: 11, fontWeight: 600,
                    background: seg.show_in_nav ? '#f0f9ff' : '#fff',
                    color: seg.show_in_nav ? '#0369a1' : '#9ca3af',
                  }}
                >
                  <Compass size={12} /> Nav
                </button>
                <button
                  type="button"
                  onClick={() => toggleSegmentFlag(seg.slug, 'show_on_home')}
                  title="Toggle visibility on homepage"
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 10px', borderRadius: 8,
                    border: '1px solid #e5e7eb', cursor: 'pointer', fontSize: 11, fontWeight: 600,
                    background: seg.show_on_home ? '#fffbeb' : '#fff',
                    color: seg.show_on_home ? '#b45309' : '#9ca3af',
                  }}
                >
                  <ShoppingBag size={12} /> Home
                </button>
                <button
                  type="button"
                  onClick={() => toggleSegmentFlag(seg.slug, 'enabled')}
                  title={seg.enabled ? 'Turn OFF everywhere' : 'Turn ON everywhere'}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 4, padding: '6px 11px', borderRadius: 8,
                    border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 700,
                    background: seg.enabled ? '#dcfce7' : '#f3f4f6',
                    color: seg.enabled ? '#15803d' : '#6b7280',
                  }}
                >
                  {seg.enabled ? <Eye size={13} /> : <EyeOff size={13} />}
                  {seg.enabled ? 'ON' : 'OFF'}
                </button>
                {!seg.is_core && (
                  <button
                    type="button"
                    onClick={() => removeSegment(seg.slug)}
                    title="Delete custom segment"
                    style={{ background: '#fef2f2', border: 'none', cursor: 'pointer', borderRadius: 8, width: 30, height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ef4444' }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Product Categories (Real DB Categories) */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #f3f4f6', padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 700, color: '#111827' }}>
              <FolderPlus size={16} color="#c9a96e" /> Product Categories ({dbCategories.length})
            </div>
            <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 2 }}>
              Create or toggle real product categories under Men, Women, or any custom Segment.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowCatForm(f => !f)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 10, border: 'none', cursor: 'pointer', background: '#c9a96e', color: '#1a1a18', fontSize: 12.5, fontWeight: 700 }}
          >
            <Plus size={14} /> Add New Category
          </button>
        </div>

        {showCatForm && (
          <form onSubmit={createDbCategory} style={{ background: '#f9fafb', borderRadius: 12, border: '1.5px solid #e5e7eb', padding: 16, marginBottom: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#111827', marginBottom: 10 }}>New Store Category</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Category Name *</label>
                <input
                  required
                  value={newCat.name}
                  onChange={e => setNewCat(p => ({ ...p, name: e.target.value, slug: toSlug(e.target.value) }))}
                  placeholder="e.g. Linen Shirts"
                  style={inp}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Slug *</label>
                <input
                  required
                  value={newCat.slug}
                  onChange={e => setNewCat(p => ({ ...p, slug: toSlug(e.target.value) }))}
                  placeholder="e.g. linen-shirts"
                  style={{ ...inp, fontFamily: 'monospace' }}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Segment *</label>
                <select value={newCat.gender} onChange={e => setNewCat(p => ({ ...p, gender: e.target.value }))} style={inp}>
                  {allSegments.map(seg => (
                    <option key={seg.slug} value={seg.slug}>{seg.label}</option>
                  ))}
                  <option value="unisex">Unisex / Shared</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Sort Order</label>
                <input
                  type="number"
                  value={newCat.sort_order}
                  onChange={e => setNewCat(p => ({ ...p, sort_order: e.target.value }))}
                  style={inp}
                />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" disabled={creatingCat}
                style={{ padding: '9px 20px', borderRadius: 9, border: 'none', cursor: 'pointer', background: '#1a1a18', color: '#fff', fontSize: 13, fontWeight: 600 }}>
                {creatingCat ? 'Creating...' : 'Create Category'}
              </button>
              <button type="button" onClick={() => setShowCatForm(false)}
                style={{ padding: '9px 18px', borderRadius: 9, border: '1.5px solid #e5e7eb', cursor: 'pointer', background: '#fff', color: '#374151', fontSize: 13 }}>
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Segment Filter Pills */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {[
            { key: 'all', label: `All (${dbCategories.length})` },
            ...allSegments.map(s => ({
              key: s.slug,
              label: `${s.label} (${dbCategories.filter(c => String(c.gender || '').toLowerCase() === s.slug).length})`,
            })),
            { key: 'general', label: `Shared / Unisex (${dbCategories.filter(c => !c.gender || c.gender === 'unisex').length})` },
          ].map(tab => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setCatFilter(tab.key)}
              style={{
                padding: '6px 14px', borderRadius: 100, fontSize: 12, fontWeight: 600, cursor: 'pointer', border: 'none',
                background: catFilter === tab.key ? '#1a1a18' : '#f3f4f6',
                color: catFilter === tab.key ? '#faf9f6' : '#4b5563',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Category Pills / Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 8, maxHeight: 360, overflowY: 'auto', paddingRight: 4 }}>
          {visibleDbCategories.map(cat => (
            <div key={cat.id} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
              padding: '9px 12px', borderRadius: 9, border: '1px solid #f3f4f6',
              background: cat.is_active ? '#fff' : '#f9fafb', opacity: cat.is_active ? 1 : 0.65,
            }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: '#111827', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {cat.name}
                </div>
                <div style={{ fontSize: 10.5, color: '#9ca3af', fontFamily: 'monospace' }}>
                  {cat.gender || 'shared'} · {cat.slug}
                </div>
              </div>
              <button
                type="button"
                onClick={() => toggleDbCategoryActive(cat)}
                title={cat.is_active ? 'Hide category' : 'Enable category'}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: cat.is_active ? '#16a34a' : '#9ca3af', display: 'flex', padding: 2 }}
              >
                {cat.is_active ? <ToggleRight size={22} /> : <ToggleLeft size={22} />}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
