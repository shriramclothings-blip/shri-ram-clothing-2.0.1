import { useState, useEffect } from 'react';
import { Plus, Trash2, Eye, EyeOff, AlertTriangle, CheckCircle, Info } from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import { useSiteSettings } from '../../context/SiteSettingsContext';

const inp = {
  width: '100%', padding: '9px 12px', fontSize: 13,
  border: '1.5px solid #e5e7eb', borderRadius: 8, outline: 'none',
  fontFamily: 'inherit', color: '#111827', background: '#fff',
};

const BLANK_CUSTOM = { label: '', slug: '', gender: 'unisex', enabled: true };

// A toggle pill that visually communicates ON / OFF
function ToggleSwitch({ checked, onChange, label, sublabel, color = '#16a34a' }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        width: '100%', padding: '16px 20px',
        background: checked ? '#f0fdf4' : '#fef9c3',
        border: `1.5px solid ${checked ? '#bbf7d0' : '#fde68a'}`,
        borderRadius: 12, cursor: 'pointer', textAlign: 'left', transition: 'all 0.2s',
      }}
    >
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: '#111827', marginBottom: 2 }}>{label}</div>
        {sublabel && <div style={{ fontSize: 12, color: '#6b7280', lineHeight: 1.5 }}>{sublabel}</div>}
      </div>
      {/* iOS-style toggle */}
      <div style={{
        position: 'relative', width: 48, height: 26, borderRadius: 13, flexShrink: 0, marginLeft: 16,
        background: checked ? color : '#d1d5db', transition: 'background 0.25s',
      }}>
        <div style={{
          position: 'absolute', top: 3, left: checked ? 25 : 3,
          width: 20, height: 20, borderRadius: '50%', background: '#fff',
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
    custom_categories: [],
  });
  const [loading, setLoading] = useState(true);
  const [saving,  setSaving]  = useState(false);
  const [newCat,  setNewCat]  = useState(BLANK_CUSTOM);
  const [showAddForm, setShowAddForm] = useState(false);

  useEffect(() => {
    api.get('/homepage/admin/category-settings')
      .then(r => setCatSettings({ men_enabled: true, women_enabled: true, custom_categories: [], ...(r.data || {}) }))
      .catch(() => toast.error('Failed to load category settings'))
      .finally(() => setLoading(false));
  }, []);

  const save = async (overrides = {}) => {
    setSaving(true);
    const payload = { ...catSettings, ...overrides };
    try {
      await api.put('/homepage/admin/category-settings', payload);
      setCatSettings(payload);
      await fetchSettings(); // propagate to global context immediately
      toast.success('Category settings saved. Changes are live!');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save');
    } finally { setSaving(false); }
  };

  const toggleMen   = (val) => save({ ...catSettings, men_enabled: val });
  const toggleWomen = (val) => save({ ...catSettings, women_enabled: val });

  const addCustomCategory = () => {
    if (!newCat.label.trim()) { toast.error('Category name is required'); return; }
    const slug = newCat.slug.trim() || newCat.label.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
    if (catSettings.custom_categories.some(c => c.slug === slug)) {
      toast.error('A category with this slug already exists');
      return;
    }
    const updated = [...catSettings.custom_categories, { ...newCat, slug, label: newCat.label.trim() }];
    save({ ...catSettings, custom_categories: updated });
    setNewCat(BLANK_CUSTOM);
    setShowAddForm(false);
  };

  const removeCustomCategory = (slug) => {
    const updated = catSettings.custom_categories.filter(c => c.slug !== slug);
    save({ ...catSettings, custom_categories: updated });
  };

  const toggleCustomCategory = (slug) => {
    const updated = catSettings.custom_categories.map(c =>
      c.slug === slug ? { ...c, enabled: !c.enabled } : c
    );
    save({ ...catSettings, custom_categories: updated });
  };

  if (loading) return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {[1,2,3].map(i => <div key={i} className="skeleton" style={{ height: 70, borderRadius: 12 }} />)}
    </div>
  );

  const bothDisabled = !catSettings.men_enabled && !catSettings.women_enabled;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

      {/* ── Info Banner ── */}
      <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 12, padding: '14px 18px', display: 'flex', gap: 12 }}>
        <Info size={18} color="#2563eb" style={{ flexShrink: 0, marginTop: 1 }} />
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#1d4ed8', marginBottom: 4 }}>How Category Controls Work</div>
          <div style={{ fontSize: 12, color: '#1e40af', lineHeight: 1.65 }}>
            Turning a category <strong>OFF</strong> hides it everywhere — the navbar, homepage sections, shop filters, and all banners linking to that gender.
            Turning it <strong>ON</strong> restores all references instantly. Custom categories let you define entirely new shop segments that appear in the navbar and shop page alongside Men/Women.
          </div>
        </div>
      </div>

      {/* ── Warning if both are off ── */}
      {bothDisabled && (
        <div style={{ background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 12, padding: '14px 18px', display: 'flex', gap: 12 }}>
          <AlertTriangle size={18} color="#d97706" style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ fontSize: 13, color: '#92400e', lineHeight: 1.6 }}>
            <strong>Both Men and Women categories are off.</strong> Your shop will show no gender-specific content. Make sure you have custom categories or unisex products to display.
          </div>
        </div>
      )}

      {/* ── Core Category Toggles ── */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #f3f4f6', padding: 20 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: '#111827', marginBottom: 4 }}>Core Categories</div>
        <div style={{ fontSize: 12, color: '#9ca3af', marginBottom: 18 }}>
          Toggle core gender segments on or off. The change is applied live across the entire website.
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <ToggleSwitch
            checked={catSettings.men_enabled}
            onChange={toggleMen}
            color="#2563eb"
            label="🧔 Men's Category"
            sublabel={catSettings.men_enabled
              ? "Visible — Men's products, navbar links, homepage sections, and shop filters are all shown."
              : "Hidden — All Men's references are removed from the site. Products still exist in the database."
            }
          />
          <ToggleSwitch
            checked={catSettings.women_enabled}
            onChange={toggleWomen}
            color="#be185d"
            label="👗 Women's Category"
            sublabel={catSettings.women_enabled
              ? "Visible — Women's products, navbar links, homepage sections, and shop filters are all shown."
              : "Hidden — All Women's references are removed from the site. Products still exist in the database."
            }
          />
        </div>
      </div>

      {/* ── Custom Categories ── */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #f3f4f6', padding: 20 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 4, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>Custom Categories</div>
            <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 2 }}>
              Add new segments (e.g. "Kids", "Accessories", "Sports") that appear in the navbar and shop page.
            </div>
          </div>
          <button
            onClick={() => setShowAddForm(f => !f)}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 10, border: 'none', cursor: 'pointer', background: '#c9a96e', color: '#fff', fontSize: 13, fontWeight: 600 }}
          >
            <Plus size={14} /> Add Category
          </button>
        </div>

        {/* Add form */}
        {showAddForm && (
          <div style={{ background: '#f9fafb', borderRadius: 10, border: '1.5px solid #e5e7eb', padding: 16, marginTop: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: '#111827' }}>New Custom Category</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5 }}>
                  Display Name *
                </label>
                <input
                  value={newCat.label}
                  onChange={e => setNewCat(p => ({ ...p, label: e.target.value }))}
                  placeholder="e.g. Kids"
                  style={inp}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5 }}>
                  URL Slug <span style={{ fontWeight: 400 }}>(auto-generated if blank)</span>
                </label>
                <input
                  value={newCat.slug}
                  onChange={e => setNewCat(p => ({ ...p, slug: e.target.value.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '') }))}
                  placeholder="e.g. kids"
                  style={inp}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5 }}>Gender Filter</label>
                <select
                  value={newCat.gender}
                  onChange={e => setNewCat(p => ({ ...p, gender: e.target.value }))}
                  style={inp}
                >
                  <option value="unisex">Unisex (no gender filter)</option>
                  <option value="men">Men</option>
                  <option value="women">Women</option>
                </select>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 22 }}>
                <input
                  type="checkbox" id="new_cat_enabled"
                  checked={newCat.enabled}
                  onChange={e => setNewCat(p => ({ ...p, enabled: e.target.checked }))}
                  style={{ accentColor: '#c9a96e', width: 16, height: 16, cursor: 'pointer' }}
                />
                <label htmlFor="new_cat_enabled" style={{ fontSize: 13, fontWeight: 600, color: '#374151', cursor: 'pointer' }}>
                  Enabled on launch
                </label>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={addCustomCategory} disabled={saving}
                style={{ padding: '9px 20px', borderRadius: 10, border: 'none', cursor: 'pointer', background: '#1a1a18', color: '#fff', fontSize: 13, fontWeight: 600 }}>
                {saving ? 'Saving...' : 'Add Category'}
              </button>
              <button onClick={() => { setShowAddForm(false); setNewCat(BLANK_CUSTOM); }}
                style={{ padding: '9px 20px', borderRadius: 10, border: '1.5px solid #e5e7eb', cursor: 'pointer', background: '#fff', color: '#374151', fontSize: 13 }}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Existing custom categories */}
        {catSettings.custom_categories.length === 0 ? (
          <div style={{ marginTop: 16, padding: '24px 20px', textAlign: 'center', background: '#f9fafb', borderRadius: 10, border: '1.5px dashed #e5e7eb' }}>
            <div style={{ fontSize: 24, marginBottom: 8 }}>🗂️</div>
            <div style={{ fontSize: 13, color: '#6b7280', fontWeight: 600 }}>No custom categories yet</div>
            <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4 }}>
              Custom categories appear in the navbar and shop filter alongside Men & Women.
            </div>
          </div>
        ) : (
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {catSettings.custom_categories.map((cat, idx) => (
              <div key={cat.slug} style={{
                display: 'flex', alignItems: 'center', gap: 12,
                background: cat.enabled ? '#fff' : '#fef9c3',
                border: `1.5px solid ${cat.enabled ? '#f3f4f6' : '#fde68a'}`,
                borderRadius: 10, padding: '12px 14px', transition: 'all 0.2s',
              }}>
                {/* Position */}
                <div style={{ width: 24, height: 24, borderRadius: '50%', background: '#f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#6b7280', flexShrink: 0 }}>
                  {idx + 1}
                </div>

                {/* Info */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#111827' }}>{cat.label}</div>
                  <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 1 }}>
                    slug: <code style={{ background: '#f3f4f6', padding: '1px 4px', borderRadius: 3 }}>{cat.slug}</code>
                    &nbsp;·&nbsp;
                    gender: <span style={{ fontWeight: 600 }}>{cat.gender}</span>
                    &nbsp;·&nbsp;
                    links to: <code style={{ background: '#f3f4f6', padding: '1px 4px', borderRadius: 3 }}>/shop?{cat.gender !== 'unisex' ? `gender=${cat.gender}&` : ''}category={cat.slug}</code>
                  </div>
                </div>

                {/* Toggle */}
                <button
                  onClick={() => toggleCustomCategory(cat.slug)}
                  title={cat.enabled ? 'Disable this category' : 'Enable this category'}
                  style={{ background: cat.enabled ? '#f0fdf4' : '#fef3c7', border: 'none', cursor: 'pointer', borderRadius: 8, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {cat.enabled ? <Eye size={14} color="#16a34a" /> : <EyeOff size={14} color="#d97706" />}
                </button>

                {/* Delete */}
                <button
                  onClick={() => removeCustomCategory(cat.slug)}
                  title="Remove category"
                  style={{ background: '#fef2f2', border: 'none', cursor: 'pointer', borderRadius: 8, width: 32, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Trash2 size={13} color="#f87171" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Live status summary ── */}
      <div style={{ background: catSettings.men_enabled && catSettings.women_enabled ? '#f0fdf4' : '#fff7ed', border: `1px solid ${catSettings.men_enabled && catSettings.women_enabled ? '#bbf7d0' : '#fed7aa'}`, borderRadius: 12, padding: '14px 18px', display: 'flex', gap: 12 }}>
        <CheckCircle size={18} color={catSettings.men_enabled && catSettings.women_enabled ? '#16a34a' : '#d97706'} style={{ flexShrink: 0, marginTop: 1 }} />
        <div>
          <div style={{ fontSize: 13, fontWeight: 700, color: catSettings.men_enabled && catSettings.women_enabled ? '#166534' : '#92400e', marginBottom: 4 }}>
            Current Status
          </div>
          <div style={{ fontSize: 12, color: catSettings.men_enabled && catSettings.women_enabled ? '#166534' : '#92400e', lineHeight: 1.65 }}>
            <strong>Men's:</strong> {catSettings.men_enabled ? '✅ Enabled' : '❌ Hidden'}
            &nbsp;&nbsp;|&nbsp;&nbsp;
            <strong>Women's:</strong> {catSettings.women_enabled ? '✅ Enabled' : '❌ Hidden'}
            {catSettings.custom_categories.filter(c => c.enabled).length > 0 && (
              <>
                &nbsp;&nbsp;|&nbsp;&nbsp;
                <strong>Custom:</strong> {catSettings.custom_categories.filter(c => c.enabled).map(c => c.label).join(', ')}
              </>
            )}
          </div>
        </div>
      </div>

    </div>
  );
}
