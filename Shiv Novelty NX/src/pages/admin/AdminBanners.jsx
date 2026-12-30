import { useState, useEffect } from 'react';
import { Plus, Pencil, Trash2, X, Upload, ToggleLeft, ToggleRight, GripVertical, Image as ImageIcon, Video } from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import MediaPickerModal from '../../components/admin/MediaPickerModal';

const blank = { heading: '', subheading: '', description: '', cta_text: '', cta_link: '', sort_order: 0, is_active: true, starts_at: '', ends_at: '', banner_slot: 'hero', aspect_ratio: '16:6.5', focal_point: '50% 50%', desktop_image: '', mobile_image: '', video_url: '' };
const inp = { width: '100%', padding: '9px 12px', fontSize: 13, border: '1.5px solid #e5e7eb', borderRadius: 8, outline: 'none', fontFamily: 'inherit', color: '#111827', background: '#fff' };

export default function AdminBanners() {
  const [banners, setBanners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(blank);
  const [desktopFile, setDesktopFile] = useState(null);
  const [mobileFile, setMobileFile] = useState(null);
  const [videoFile, setVideoFile] = useState(null);
  const [desktopPreview, setDesktopPreview] = useState('');
  const [mobilePreview, setMobilePreview] = useState('');
  const [videoPreview, setVideoPreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState({ open: false, field: 'desktop_image', mediaType: 'image' });

  const load = async () => {
    try {
      const res = await api.get('/homepage/admin/banners');
      setBanners(res.data);
    } catch { toast.error('Failed to load banners'); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const openAdd = () => {
    setEditing(null); setForm(blank);
    setDesktopFile(null); setMobileFile(null); setVideoFile(null);
    setDesktopPreview(''); setMobilePreview(''); setVideoPreview('');
    setShowForm(true);
  };

  const openEdit = (b) => {
    setEditing(b);
    setForm({
      heading: b.heading || '', subheading: b.subheading || '', description: b.description || '',
      cta_text: b.cta_text || '', cta_link: b.cta_link || '',
      sort_order: b.sort_order || 0, is_active: b.is_active,
      starts_at: b.starts_at ? b.starts_at.slice(0, 16) : '',
      ends_at: b.ends_at ? b.ends_at.slice(0, 16) : '',
      banner_slot: b.banner_slot || 'hero',
      aspect_ratio: b.aspect_ratio || '16:6.5',
      focal_point: b.focal_point || '50% 50%',
      desktop_image: b.desktop_image || '',
      mobile_image: b.mobile_image || '',
      video_url: b.video_url || '',
    });
    setDesktopFile(null); setMobileFile(null); setVideoFile(null);
    setDesktopPreview(b.desktop_image || '');
    setMobilePreview(b.mobile_image || '');
    setVideoPreview(b.video_url || '');
    setShowForm(true);
  };

  const handleDesktop = (e) => {
    const f = e.target.files[0]; if (!f) return;
    setDesktopFile(f); setDesktopPreview(URL.createObjectURL(f));
  };
  const handleMobile = (e) => {
    const f = e.target.files[0]; if (!f) return;
    setMobileFile(f); setMobilePreview(URL.createObjectURL(f));
  };
  const handleVideo = (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 200 * 1024 * 1024) { toast.error('Video must be under 200MB'); return; }
    setVideoFile(f); setVideoPreview(URL.createObjectURL(f));
  };
  const removeVideo = () => { setVideoFile(null); setVideoPreview(''); setForm(p => ({ ...p, video_url: '' })); };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => fd.append(k, v));
      if (desktopFile) fd.append('desktop', desktopFile);
      if (mobileFile)  fd.append('mobile',  mobileFile);
      if (videoFile)   fd.append('video',   videoFile);
      if (!videoPreview && !videoFile && editing?.video_url) fd.append('remove_video', 'true');
      if (editing) {
        await api.put(`/homepage/admin/banners/${editing.id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Banner updated!');
      } else {
        await api.post('/homepage/admin/banners', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Banner created!');
      }
      setShowForm(false); load();
    } catch (err) { toast.error(err.response?.data?.message || 'Failed'); }
    finally { setSaving(false); }
  };

  const toggleActive = async (b) => {
    try {
      await api.put(`/homepage/admin/banners/${b.id}`, { is_active: !b.is_active });
      load();
    } catch { toast.error('Failed'); }
  };

  const deleteBanner = async (id) => {
    if (!confirm('Delete this banner?')) return;
    try { await api.delete(`/homepage/admin/banners/${id}`); toast.success('Deleted'); load(); }
    catch { toast.error('Failed'); }
  };

  const moveOrder = async (id, direction, currentOrder) => {
    try {
      await api.put(`/homepage/admin/banners/${id}`, { sort_order: currentOrder + direction });
      load();
    } catch { toast.error('Failed'); }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>Hero Banners</div>
          <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 2 }}>Manage homepage hero banners with scheduling</div>
        </div>
        <button onClick={openAdd} className="btn-orange" style={{ padding: '9px 18px', borderRadius: 10, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
          <Plus size={15} /> Add Banner
        </button>
      </div>

      {/* Form */}
      {showForm && (
        <form onSubmit={handleSubmit} style={{ background: '#fff', borderRadius: 14, border: '1.5px solid #fed7aa', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>{editing ? 'Edit Banner' : 'New Banner'}</span>
            <button type="button" onClick={() => setShowForm(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', display: 'flex' }}><X size={18} /></button>
          </div>

          {/* Image uploads */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {/* Desktop image */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#6b7280' }}>Desktop Image</span>
                <button type="button" onClick={() => setPicker({ open: true, field: 'desktop_image', mediaType: 'image' })}
                  style={{ fontSize: 11, fontWeight: 600, color: '#8c6d46', background: 'none', border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <ImageIcon size={12} /> Select from Media Library
                </button>
              </div>
              <label style={{ display: 'block', cursor: 'pointer' }}>
                {desktopPreview ? (
                  <div style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', height: 100 }}>
                    <img src={desktopPreview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: form.focal_point || '50% 50%' }} />
                    <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0, transition: '0.2s' }}
                      onMouseEnter={e => e.currentTarget.style.opacity = 1}
                      onMouseLeave={e => e.currentTarget.style.opacity = 0}>
                      <span style={{ color: '#fff', fontSize: 12, fontWeight: 600 }}>Change</span>
                    </div>
                  </div>
                ) : (
                  <div style={{ height: 100, border: '2px dashed #e5e7eb', borderRadius: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, background: '#f9fafb' }}>
                    <Upload size={18} color="#9ca3af" />
                    <span style={{ fontSize: 11, color: '#9ca3af' }}>Upload desktop image</span>
                  </div>
                )}
                <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleDesktop} />
              </label>
            </div>

            {/* Mobile image */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#6b7280' }}>Mobile Image</span>
                <button type="button" onClick={() => setPicker({ open: true, field: 'mobile_image', mediaType: 'image' })}
                  style={{ fontSize: 11, fontWeight: 600, color: '#8c6d46', background: 'none', border: 'none', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <ImageIcon size={12} /> Select from Media Library
                </button>
              </div>
              <label style={{ display: 'block', cursor: 'pointer' }}>
                {mobilePreview ? (
                  <div style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', height: 100 }}>
                    <img src={mobilePreview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: form.focal_point || '50% 50%' }} />
                    <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: 0, transition: '0.2s' }}
                      onMouseEnter={e => e.currentTarget.style.opacity = 1}
                      onMouseLeave={e => e.currentTarget.style.opacity = 0}>
                      <span style={{ color: '#fff', fontSize: 12, fontWeight: 600 }}>Change</span>
                    </div>
                  </div>
                ) : (
                  <div style={{ height: 100, border: '2px dashed #e5e7eb', borderRadius: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, background: '#f9fafb' }}>
                    <Upload size={18} color="#9ca3af" />
                    <span style={{ fontSize: 11, color: '#9ca3af' }}>Upload mobile image</span>
                  </div>
                )}
                <input type="file" accept="image/*" style={{ display: 'none' }} onChange={handleMobile} />
              </label>
            </div>
          </div>

          {/* Aspect Ratio, Focal Point & Media Library Video Option */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Aspect Ratio</label>
              <select value={form.aspect_ratio} onChange={e => setForm(p => ({ ...p, aspect_ratio: e.target.value }))} style={inp}>
                {['16:6.5', '16:9', '21:9', '4:3'].map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Focal Crop Position</label>
              <select value={form.focal_point} onChange={e => setForm(p => ({ ...p, focal_point: e.target.value }))} style={inp}>
                <option value="50% 50%">Center (50% 50%)</option>
                <option value="50% 20%">Top Focus (50% 20%)</option>
                <option value="50% 80%">Bottom Focus (50% 80%)</option>
                <option value="20% 50%">Left Focus (20% 50%)</option>
                <option value="80% 50%">Right Focus (80% 50%)</option>
              </select>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button type="button" onClick={() => setPicker({ open: true, field: 'video_url', mediaType: 'video' })}
                style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid #1a1a18', background: '#faf9f6', color: '#1a1a18', fontSize: 12, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Video size={13} /> Pick Video from Library
              </button>
            </div>
          </div>

          {/* Video upload */}
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#374151', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
              🎬 Background Video <span style={{ fontSize: 11, fontWeight: 400, color: '#9ca3af' }}>(optional — plays silently instead of image on desktop)</span>
            </div>
            <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 8 }}>
              Upload a horizontal MP4/WebM video (max 200MB). If both image and video are set, video takes priority on desktop.
            </div>
            {videoPreview ? (
              <div style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', background: '#000', height: 120 }}>
                <video src={videoPreview} muted autoPlay loop playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <div style={{ position: 'absolute', top: 8, right: 8, display: 'flex', gap: 6 }}>
                  <label style={{ padding: '4px 10px', background: 'rgba(255,255,255,0.9)', borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: 'pointer', color: '#374151' }}>
                    Change
                    <input type="file" accept="video/mp4,video/webm,video/mov" style={{ display: 'none' }} onChange={handleVideo} />
                  </label>
                  <button type="button" onClick={removeVideo}
                    style={{ padding: '4px 10px', background: 'rgba(239,68,68,0.9)', borderRadius: 6, fontSize: 11, fontWeight: 600, color: '#fff', border: 'none', cursor: 'pointer' }}>
                    Remove
                  </button>
                </div>
                <div style={{ position: 'absolute', bottom: 8, left: 8, background: 'rgba(0,0,0,0.6)', color: '#fff', fontSize: 10, padding: '2px 8px', borderRadius: 4 }}>
                  {videoFile ? videoFile.name : 'Current video'}
                </div>
              </div>
            ) : (
              <label style={{ display: 'block', cursor: 'pointer' }}>
                <div style={{ height: 100, border: '2px dashed #c9a96e', borderRadius: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, background: '#fffbf5' }}>
                  <span style={{ fontSize: 24 }}>🎬</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#c9a96e' }}>Click to upload banner video</span>
                  <span style={{ fontSize: 10, color: '#9ca3af' }}>MP4 · WebM · MOV · Max 200MB · Horizontal (16:9)</span>
                </div>
                <input type="file" accept="video/mp4,video/webm,video/mov,video/quicktime" style={{ display: 'none' }} onChange={handleVideo} />
              </label>
            )}
          </div>

          {/* Text fields */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5 }}>Heading</label>
              <input value={form.heading} onChange={e => setForm(p => ({ ...p, heading: e.target.value }))} placeholder="e.g. Festive Beauty & Jewellery Collection" style={inp} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5 }}>Subheading</label>
              <input value={form.subheading} onChange={e => setForm(p => ({ ...p, subheading: e.target.value }))} placeholder="e.g. Trending beauty, jewellery & everyday essentials" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5 }}>CTA Button Text</label>
              <input value={form.cta_text} onChange={e => setForm(p => ({ ...p, cta_text: e.target.value }))} placeholder="e.g. Shop Now" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5 }}>CTA Link</label>
              <input value={form.cta_link} onChange={e => setForm(p => ({ ...p, cta_link: e.target.value }))} placeholder="e.g. /shop" style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5 }}>Start Date (optional)</label>
              <input type="datetime-local" value={form.starts_at} onChange={e => setForm(p => ({ ...p, starts_at: e.target.value }))} style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5 }}>End Date (optional)</label>
              <input type="datetime-local" value={form.ends_at} onChange={e => setForm(p => ({ ...p, ends_at: e.target.value }))} style={inp} />
            </div>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5 }}>Sort Order</label>
              <input type="number" value={form.sort_order} onChange={e => setForm(p => ({ ...p, sort_order: e.target.value }))} style={inp} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 20 }}>
              <input type="checkbox" id="is_active" checked={form.is_active} onChange={e => setForm(p => ({ ...p, is_active: e.target.checked }))} style={{ accentColor: '#c9a96e', width: 16, height: 16 }} />
              <label htmlFor="is_active" style={{ fontSize: 13, fontWeight: 600, color: '#374151', cursor: 'pointer' }}>Active</label>
            </div>
          </div>

          {/* Banner Placement */}
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, color: '#374151', display: 'block', marginBottom: 10 }}>
              📍 Banner Placement — where does this banner appear?
            </label>
            <div style={{ display: 'flex', gap: 10 }}>
              {[
                { value: 'hero', label: '🏠 Hero Banner',      desc: 'Top of homepage — full screen slider', color: '#1a1a18' },
                { value: 'mid',  label: '🎯 Mid-Page Banner',  desc: 'Middle of homepage — between sections', color: '#7c3aed' },
              ].map(opt => (
                <label key={opt.value} style={{ flex: 1, cursor: 'pointer' }}>
                  <input type="radio" name="banner_slot" value={opt.value}
                    checked={form.banner_slot === opt.value}
                    onChange={e => setForm(p => ({ ...p, banner_slot: e.target.value }))}
                    style={{ display: 'none' }} />
                  <div style={{ padding: '12px 14px', borderRadius: 10, border: `2px solid ${form.banner_slot === opt.value ? opt.color : '#e5e7eb'}`, background: form.banner_slot === opt.value ? `${opt.color}10` : '#fff', transition: 'all 0.15s' }}>
                    <div style={{ fontSize: 13, fontWeight: 700, color: form.banner_slot === opt.value ? opt.color : '#374151', marginBottom: 3 }}>{opt.label}</div>
                    <div style={{ fontSize: 11, color: '#9ca3af' }}>{opt.desc}</div>
                  </div>
                </label>
              ))}
            </div>
            {form.banner_slot === 'mid' && (
              <div style={{ marginTop: 10, padding: '10px 14px', background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 8, fontSize: 12, color: '#6d28d9' }}>
                Mid-page banners automatically appear on the homepage and auto-scroll every <strong>5 seconds</strong> (supports both photo &amp; video).
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" disabled={saving} className="btn-orange" style={{ padding: '9px 20px', borderRadius: 10, fontSize: 13 }}>
              {saving ? 'Saving...' : editing ? 'Update Banner' : 'Create Banner'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} style={{ padding: '9px 20px', borderRadius: 10, fontSize: 13, border: '1.5px solid #e5e7eb', background: '#fff', cursor: 'pointer', color: '#374151' }}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Banners list */}
      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[1,2,3].map(i => <div key={i} className="skeleton" style={{ height: 80, borderRadius: 12 }} />)}
        </div>
      ) : banners.length === 0 ? (
        <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #f3f4f6', padding: '48px', textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>
          No banners yet. Click "Add Banner" to create your first hero banner.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {banners.map((b, idx) => (
            <div key={b.id} style={{ background: '#fff', borderRadius: 14, border: '1px solid #f3f4f6', padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 14 }}>

              {/* Order controls */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <button onClick={() => moveOrder(b.id, -1, b.sort_order)} disabled={idx === 0}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 2, opacity: idx === 0 ? 0.3 : 1, fontSize: 10 }}>▲</button>
                <button onClick={() => moveOrder(b.id, 1, b.sort_order)} disabled={idx === banners.length - 1}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', padding: 2, opacity: idx === banners.length - 1 ? 0.3 : 1, fontSize: 10 }}></button>
              </div>

              {/* Preview */}
              <div style={{ width: 80, height: 50, borderRadius: 8, overflow: 'hidden', background: '#111', flexShrink: 0, position: 'relative' }}>
                {b.video_url
                  ? <>
                      <video src={b.video_url} muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      <div style={{ position: 'absolute', bottom: 2, right: 3, background: 'rgba(0,0,0,0.7)', color: '#c9a96e', fontSize: 9, padding: '1px 5px', borderRadius: 3, fontWeight: 700 }}>VIDEO</div>
                    </>
                  : b.desktop_image
                    ? <img src={b.desktop_image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>🖼</div>
                }
              </div>

              {/* Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {b.heading || <span style={{ color: '#9ca3af', fontStyle: 'italic' }}>No heading</span>}
                  </div>
                  <span style={{ flexShrink: 0, fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 100, background: b.banner_slot === 'mid' ? '#f5f3ff' : '#f3f4f6', color: b.banner_slot === 'mid' ? '#7c3aed' : '#374151' }}>
                    {b.banner_slot === 'mid' ? '🎯 Mid-Page' : '🏠 Hero'}
                  </span>
                  {b.video_url && <span style={{ flexShrink: 0, fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 100, background: '#fef9c3', color: '#854d0e' }}>🎬 Video</span>}
                </div>
                <div style={{ fontSize: 11, color: '#9ca3af', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {b.subheading || 'No subheading'}
                </div>
                {(b.starts_at || b.ends_at) && (
                  <div style={{ fontSize: 10, color: '#c9a96e', marginTop: 3, fontWeight: 600 }}>
                     {b.starts_at ? new Date(b.starts_at).toLocaleDateString('en-IN') : ''}  {b.ends_at ? new Date(b.ends_at).toLocaleDateString('en-IN') : ''}
                  </div>
                )}
              </div>

              {/* CTA info */}
              {b.cta_text && (
                <div style={{ fontSize: 11, background: '#fff7ed', color: '#c9a96e', padding: '3px 8px', borderRadius: 6, fontWeight: 600, whiteSpace: 'nowrap', flexShrink: 0 }}>
                  {b.cta_text}
                </div>
              )}

              {/* Toggle */}
              <button onClick={() => toggleActive(b)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: b.is_active ? '#22c55e' : '#d1d5db', flexShrink: 0 }}>
                {b.is_active ? <ToggleRight size={26} /> : <ToggleLeft size={26} />}
              </button>

              {/* Actions */}
              <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                <button onClick={() => openEdit(b)} style={{ width: 30, height: 30, borderRadius: 8, border: 'none', cursor: 'pointer', background: '#fff7ed', color: '#c9a96e', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Pencil size={13} />
                </button>
                <button onClick={() => deleteBanner(b.id)} style={{ width: 30, height: 30, borderRadius: 8, border: 'none', cursor: 'pointer', background: '#fef2f2', color: '#f87171', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <MediaPickerModal
        open={picker.open}
        mediaType={picker.mediaType}
        onClose={() => setPicker(p => ({ ...p, open: false }))}
        onSelect={(url) => {
          setForm(p => ({ ...p, [picker.field]: url }));
          if (picker.field === 'desktop_image') { setDesktopFile(null); setDesktopPreview(url); }
          if (picker.field === 'mobile_image')  { setMobileFile(null); setMobilePreview(url); }
          if (picker.field === 'video_url')     { setVideoFile(null); setVideoPreview(url); }
        }}
      />
    </div>
  );
}
