import { useState, useEffect } from 'react';
import {
  GripVertical, Plus, Copy, Pencil, Trash2, Eye, EyeOff, Save, Rocket, RotateCcw,
  ExternalLink, Image as ImageIcon, Video, X, ChevronUp, ChevronDown, CheckCircle,
} from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import MediaPickerModal from '../../components/admin/MediaPickerModal';

const SECTION_CATALOG = [
  { type: 'categories',              label: 'Category Cards & Tabs',        hasMedia: false },
  { type: 'featured_products',       label: 'Featured Collection',          hasMedia: false },
  { type: 'trending_products',       label: 'Trending Products',            hasMedia: false },
  { type: 'new_arrivals',            label: 'New Arrivals',                 hasMedia: false },
  { type: 'best_sellers',            label: 'Best Sellers',                 hasMedia: false },
  { type: 'men_collection_banner',   label: 'Men Collection Banner',        hasMedia: false },
  { type: 'men_casual',              label: 'Men — Shirts & Casuals',       hasMedia: false },
  { type: 'men_ethnic',              label: 'Men — Ethnic & Kurta',         hasMedia: false },
  { type: 'men_formal',              label: 'Men — Tailoring & Blazers',    hasMedia: false },
  { type: 'promo_banner',            label: 'Promotional / Campaign Banner',hasMedia: true  },
  { type: 'offer_banner',            label: 'Editorial Heritage Banner',    hasMedia: false },
  { type: 'mid_banner',              label: 'Mid-Page Banner Slider',       hasMedia: false },
  { type: 'video_section',           label: 'Horizontal Video (16:9)',      hasMedia: true  },
  { type: 'vertical_video',          label: 'Vertical Video (9:16)',        hasMedia: true  },
  { type: 'reels',                   label: 'Shop the Look Reels',          hasMedia: false },
  { type: 'personalized_recommended',label: 'Personalized: Recommended For You', hasMedia: false },
  { type: 'recently_viewed',         label: 'Personalized: Recently Viewed',hasMedia: false },
  { type: 'based_on_interests',      label: 'Personalized: Based On Interests', hasMedia: false },
];

const FOCAL_POINTS = [
  { label: 'Center',      value: '50% 50%' },
  { label: 'Top Focus',   value: '50% 20%' },
  { label: 'Bottom Focus',value: '50% 80%' },
  { label: 'Left Focus',  value: '20% 50%' },
  { label: 'Right Focus', value: '80% 50%' },
];

const ASPECT_RATIOS = ['16:9', '16:6', '21:9', '4:3', '9:16'];

const inp = { width: '100%', padding: '9px 12px', fontSize: 13, border: '1px solid #d1d5db', borderRadius: 8, background: '#fff', color: '#111827' };

export default function AdminVisualBuilder() {
  const [sections, setSections] = useState([]);
  const [hasUnpublished, setHasUnpublished] = useState(false);
  const [publishedAt, setPublishedAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dragIdx, setDragIdx] = useState(null);
  const [editingIdx, setEditingIdx] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [mediaModal, setMediaModal] = useState({ open: false, field: 'image_url', mediaType: 'all' });

  const loadState = async () => {
    setLoading(true);
    try {
      const res = await api.get('/homepage/admin/builder');
      setSections(res.data?.draft_sections || []);
      setHasUnpublished(!!res.data?.has_unpublished_changes);
      setPublishedAt(res.data?.published_at || null);
    } catch {
      toast.error('Failed to load homepage builder');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadState(); }, []);

  const persistDraft = async (nextSections) => {
    setSaving(true);
    try {
      await api.put('/homepage/admin/builder/draft', { sections: nextSections });
      setHasUnpublished(true);
      toast.success('Draft saved');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save draft');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    if (!confirm('Publish draft homepage layout live to Shri Ram Clothings customers?')) return;
    setSaving(true);
    try {
      await api.post('/homepage/admin/builder/publish', { sections });
      setHasUnpublished(false);
      setPublishedAt(new Date().toISOString());
      toast.success('Homepage layout published live!');
      loadState();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to publish');
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = async () => {
    if (!confirm('Discard unpublished draft edits and restore live published layout?')) return;
    setSaving(true);
    try {
      const res = await api.post('/homepage/admin/builder/discard');
      setSections(res.data?.sections_draft || []);
      setHasUnpublished(false);
      toast.success('Draft reset to live homepage');
    } catch {
      toast.error('Failed to discard draft');
    } finally {
      setSaving(false);
    }
  };

  const handleDragStart = (idx) => setDragIdx(idx);
  const handleDragOver = (e) => e.preventDefault();
  const handleDrop = (dropIdx) => {
    if (dragIdx === null || dragIdx === dropIdx) { setDragIdx(null); return; }
    const next = [...sections];
    const [moved] = next.splice(dragIdx, 1);
    next.splice(dropIdx, 0, moved);
    setSections(next);
    setHasUnpublished(true);
    setDragIdx(null);
  };

  const moveBy = (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= sections.length) return;
    const next = [...sections];
    [next[idx], next[target]] = [next[target], next[idx]];
    setSections(next);
    setHasUnpublished(true);
  };

  const duplicateSection = (idx) => {
    const src = sections[idx];
    const clone = {
      ...src,
      id: `draft_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: src.title ? `${src.title} (Copy)` : `${src.type} Copy`,
      config: { ...(src.config || {}) },
    };
    const next = [...sections];
    next.splice(idx + 1, 0, clone);
    setSections(next);
    setHasUnpublished(true);
    toast.success('Section duplicated — click Save Draft or Publish Live');
  };

  const toggleActive = (idx) => {
    const next = sections.map((s, i) => i === idx ? { ...s, is_active: s.is_active === false } : s);
    setSections(next);
    setHasUnpublished(true);
  };

  const removeSection = (idx) => {
    if (!confirm('Remove this section from homepage draft?')) return;
    setSections(prev => prev.filter((_, i) => i !== idx));
    setHasUnpublished(true);
  };

  const openEditor = (idx) => {
    if (idx === null) {
      setEditingIdx(-1);
      setEditDraft({
        type: 'promo_banner',
        title: 'New Campaign Collection',
        subtitle: 'Tailored craftsmanship designed for Shri Ram Clothings.',
        is_active: true,
        config: {
          eyebrow: 'NEW CAMPAIGN',
          cta_text: 'Shop Collection',
          cta_link: '/shop',
          aspect_ratio: '16:6',
          focal_point: '50% 50%',
          image_url: '',
          video_url: '',
        },
      });
      return;
    }
    const s = sections[idx];
    setEditingIdx(idx);
    setEditDraft({
      ...s,
      config: { aspect_ratio: '16:6', focal_point: '50% 50%', ...(s.config || {}) },
    });
  };

  const applyEditor = (e) => {
    e.preventDefault();
    if (editingIdx === -1) {
      setSections(prev => [...prev, { ...editDraft, id: `draft_${Date.now()}` }]);
    } else {
      setSections(prev => prev.map((s, i) => i === editingIdx ? editDraft : s));
    }
    setHasUnpublished(true);
    setEditingIdx(null);
    setEditDraft(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header & Draft/Publish Controls */}
      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, color: '#111827' }}>Drag-and-Drop Homepage Visual Builder</h2>
            <span style={{
              fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 100,
              background: hasUnpublished ? '#fef3c7' : '#dcfce7',
              color: hasUnpublished ? '#92400e' : '#166534',
            }}>
              {hasUnpublished ? 'Unpublished Draft Changes' : 'Live & Published'}
            </span>
          </div>
          <p style={{ fontSize: 12.5, color: '#6b7280', marginTop: 4 }}>
            Drag rows to reorder, duplicate/hide sections, swap images or videos via Media Library, preview draft, and publish.
            {publishedAt && ` Last published: ${new Date(publishedAt).toLocaleString('en-IN')}`}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => openEditor(null)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 14px', borderRadius: 8, border: '1px solid #1a1a18', background: '#fff', color: '#1a1a18', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
            <Plus size={14} /> Add Section
          </button>
          <a href="/?preview=draft" target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 14px', borderRadius: 8, border: '1px solid #d1d5db', background: '#faf9f6', color: '#111827', fontSize: 12.5, fontWeight: 600, textDecoration: 'none' }}>
            <ExternalLink size={14} /> Preview Draft
          </a>
          <button type="button" onClick={() => persistDraft(sections)} disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 14px', borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', color: '#111827', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
            <Save size={14} /> Save Draft
          </button>
          {hasUnpublished && (
            <button type="button" onClick={handleDiscard} disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 12px', borderRadius: 8, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' }}>
              <RotateCcw size={14} /> Discard
            </button>
          )}
          <button type="button" onClick={handlePublish} disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 8, border: 'none', background: '#1a1a18', color: '#faf9f6', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
            <Rocket size={14} color="#c9a96e" /> {saving ? 'Publishing...' : 'Publish Live'}
          </button>
        </div>
      </div>

      {/* Draggable Section List */}
      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {loading ? (
          Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton" style={{ height: 58, borderRadius: 8 }} />)
        ) : sections.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 40, color: '#6b7280', fontSize: 13 }}>
            No sections configured. Click "Add Section" to build your dynamic homepage.
          </div>
        ) : (
          sections.map((sec, idx) => {
            const meta = SECTION_CATALOG.find(c => c.type === sec.type);
            const hidden = sec.is_active === false;
            return (
              <div
                key={sec.id || `${sec.type}-${idx}`}
                draggable
                onDragStart={() => handleDragStart(idx)}
                onDragOver={handleDragOver}
                onDrop={() => handleDrop(idx)}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 14px',
                  borderRadius: 10, border: dragIdx === idx ? '1.5px dashed #c9a96e' : '1px solid #e5e7eb',
                  background: hidden ? '#f9fafb' : '#ffffff', opacity: hidden ? 0.65 : 1, cursor: 'grab', flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: '1 1 260px' }}>
                  <GripVertical size={18} color="#9ca3af" style={{ flexShrink: 0 }} />
                  <span style={{ width: 26, height: 26, borderRadius: 6, background: '#f5f0e8', color: '#8c6d46', fontSize: 11.5, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    {idx + 1}
                  </span>
                  {(sec.config?.image_url || sec.config?.video_url) && (
                    <div style={{ width: 48, height: 34, borderRadius: 6, overflow: 'hidden', background: '#111827', flexShrink: 0 }}>
                      {sec.config?.video_url
                        ? <video src={sec.config.video_url} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        : <img src={sec.config.image_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                    </div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>
                        {sec.title || meta?.label || sec.type}
                      </span>
                      <span style={{ fontSize: 10.5, fontWeight: 600, padding: '2px 7px', borderRadius: 5, background: '#f3f4f6', color: '#4b5563' }}>
                        {meta?.label || sec.type}
                      </span>
                    </div>
                    {sec.subtitle && (
                      <p style={{ fontSize: 12, color: '#6b7280', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sec.subtitle}</p>
                    )}
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button type="button" onClick={() => moveBy(idx, -1)} disabled={idx === 0} title="Move Up" style={{ padding: 6, borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: idx === 0 ? 'not-allowed' : 'pointer', opacity: idx === 0 ? 0.35 : 1 }}><ChevronUp size={14} /></button>
                  <button type="button" onClick={() => moveBy(idx, 1)} disabled={idx === sections.length - 1} title="Move Down" style={{ padding: 6, borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: idx === sections.length - 1 ? 'not-allowed' : 'pointer', opacity: idx === sections.length - 1 ? 0.35 : 1 }}><ChevronDown size={14} /></button>
                  <button type="button" onClick={() => duplicateSection(idx)} title="Duplicate Section" style={{ padding: '6px 9px', borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                    <Copy size={13} /> Duplicate
                  </button>
                  <button type="button" onClick={() => openEditor(idx)} title="Edit Visual Properties" style={{ padding: '6px 9px', borderRadius: 6, border: '1px solid #1a1a18', background: '#fff', color: '#1a1a18', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                    <Pencil size={13} /> Edit
                  </button>
                  <button type="button" onClick={() => toggleActive(idx)} title={hidden ? 'Show Section' : 'Hide Section'} style={{ padding: 6, borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', color: hidden ? '#6b7280' : '#16a34a' }}>
                    {hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                  <button type="button" onClick={() => removeSection(idx)} title="Delete Section" style={{ padding: 6, borderRadius: 6, border: '1px solid #fecaca', background: '#fef2f2', cursor: 'pointer', color: '#dc2626' }}>
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Section Image / Video / Copy Editor Modal */}
      {editDraft && (
        <div onClick={() => { setEditingIdx(null); setEditDraft(null); }} style={{ position: 'fixed', inset: 0, zIndex: 1200, background: 'rgba(0,0,0,0.58)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form onClick={e => e.stopPropagation()} onSubmit={applyEditor} style={{ background: '#fff', maxWidth: 680, width: '100%', maxHeight: '88vh', overflowY: 'auto', borderRadius: 12, padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e5e7eb', paddingBottom: 12 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: '#111827' }}>
                {editingIdx === -1 ? 'Add Homepage Section' : 'Edit Section & Visual Controls'}
              </h3>
              <button type="button" onClick={() => { setEditingIdx(null); setEditDraft(null); }} style={{ border: 'none', background: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Section Type</label>
                <select value={editDraft.type} onChange={e => setEditDraft(d => ({ ...d, type: e.target.value }))} style={inp}>
                  {SECTION_CATALOG.map(s => <option key={s.type} value={s.type}>{s.label}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Eyebrow / Tag</label>
                <input value={editDraft.config?.eyebrow || ''} onChange={e => setEditDraft(d => ({ ...d, config: { ...d.config, eyebrow: e.target.value } }))} placeholder="e.g. SIGNATURE EDIT" style={inp} />
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Heading</label>
              <input value={editDraft.title || ''} onChange={e => setEditDraft(d => ({ ...d, title: e.target.value }))} placeholder="Section heading" style={inp} />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Description / Subtitle</label>
              <textarea rows={2} value={editDraft.subtitle || ''} onChange={e => setEditDraft(d => ({ ...d, subtitle: e.target.value }))} placeholder="Section description" style={inp} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Button Label</label>
                <input value={editDraft.config?.cta_text || ''} onChange={e => setEditDraft(d => ({ ...d, config: { ...d.config, cta_text: e.target.value } }))} placeholder="e.g. Shop Collection" style={inp} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Destination Link</label>
                <input value={editDraft.config?.cta_link || ''} onChange={e => setEditDraft(d => ({ ...d, config: { ...d.config, cta_link: e.target.value } }))} placeholder="/shop?gender=men" style={inp} />
              </div>
            </div>

            {/* Visual Media Picker & Crop / Aspect Ratio Controls */}
            <div style={{ background: '#faf9f6', border: '1px solid #e6e0d8', borderRadius: 10, padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <p style={{ fontSize: 12, fontWeight: 700, color: '#8c6d46', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Image / Video &amp; Framing Controls</p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Image URL</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input value={editDraft.config?.image_url || ''} onChange={e => setEditDraft(d => ({ ...d, config: { ...d.config, image_url: e.target.value } }))} placeholder="Select or paste URL" style={inp} />
                    <button type="button" onClick={() => setMediaModal({ open: true, field: 'image_url', mediaType: 'image' })} style={{ padding: '0 12px', borderRadius: 8, border: '1px solid #1a1a18', background: '#1a1a18', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <ImageIcon size={13} /> Library
                    </button>
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Video URL</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input value={editDraft.config?.video_url || ''} onChange={e => setEditDraft(d => ({ ...d, config: { ...d.config, video_url: e.target.value } }))} placeholder="Select or paste video URL" style={inp} />
                    <button type="button" onClick={() => setMediaModal({ open: true, field: 'video_url', mediaType: 'video' })} style={{ padding: '0 12px', borderRadius: 8, border: '1px solid #1a1a18', background: '#1a1a18', color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Video size={13} /> Library
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Aspect Ratio</label>
                  <select value={editDraft.config?.aspect_ratio || '16:6'} onChange={e => setEditDraft(d => ({ ...d, config: { ...d.config, aspect_ratio: e.target.value } }))} style={inp}>
                    {ASPECT_RATIOS.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: '#374151', display: 'block', marginBottom: 4 }}>Focal Crop Position</label>
                  <select value={editDraft.config?.focal_point || '50% 50%'} onChange={e => setEditDraft(d => ({ ...d, config: { ...d.config, focal_point: e.target.value } }))} style={inp}>
                    {FOCAL_POINTS.map(fp => <option key={fp.value} value={fp.value}>{fp.label} ({fp.value})</option>)}
                  </select>
                </div>
              </div>

              {(editDraft.config?.image_url || editDraft.config?.video_url) && (
                <div style={{ borderRadius: 8, overflow: 'hidden', background: '#141412', aspectRatio: editDraft.config?.aspect_ratio === '9:16' ? '9/16' : '16/6', maxHeight: 200 }}>
                  {editDraft.config?.video_url ? (
                    <video src={editDraft.config.video_url} muted loop autoPlay playsInline style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: editDraft.config?.focal_point || '50% 50%' }} />
                  ) : (
                    <img src={editDraft.config.image_url} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: editDraft.config?.focal_point || '50% 50%' }} />
                  )}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" onClick={() => { setEditingIdx(null); setEditDraft(null); }} style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
              <button type="submit" style={{ padding: '10px 22px', borderRadius: 8, border: 'none', background: '#1a1a18', color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle size={14} color="#c9a96e" /> Apply to Draft
              </button>
            </div>
          </form>
        </div>
      )}

      <MediaPickerModal
        open={mediaModal.open}
        mediaType={mediaModal.mediaType}
        onClose={() => setMediaModal(m => ({ ...m, open: false }))}
        onSelect={(url) => setEditDraft(d => ({ ...d, config: { ...d.config, [mediaModal.field]: url } }))}
      />
    </div>
  );
}
