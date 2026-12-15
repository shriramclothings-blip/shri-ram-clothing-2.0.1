import { useState, useEffect, useCallback } from 'react';
import { X, Search, Upload, Image as ImageIcon, Video, Check, Folder } from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';

export default function MediaPickerModal({ open, onClose, onSelect, mediaType = 'all', title = 'Select Media from Library' }) {
  const [items, setItems] = useState([]);
  const [folders, setFolders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [search, setSearch] = useState('');
  const [type, setType] = useState(mediaType);
  const [folderId, setFolderId] = useState('');

  const load = useCallback(async () => {
    if (!open) return;
    setLoading(true);
    try {
      const p = new URLSearchParams({ type, limit: 40 });
      if (search.trim()) p.set('search', search.trim());
      if (folderId) p.set('folder_id', folderId);
      const res = await api.get(`/admin/cloud/library?${p}`);
      setItems(res.data?.items || []);
      setFolders(res.data?.folders || []);
    } catch {
      toast.error('Failed to load media library');
    } finally {
      setLoading(false);
    }
  }, [open, type, search, folderId]);

  useEffect(() => { setType(mediaType); }, [mediaType]);
  useEffect(() => { load(); }, [load]);

  if (!open) return null;

  const handleUpload = async (e) => {
    const files = e.target.files;
    if (!files?.length) return;
    setUploading(true);
    try {
      const fd = new FormData();
      for (const f of files) fd.append('files', f);
      if (folderId) fd.append('folder_id', folderId);
      const res = await api.post('/admin/cloud/files/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const uploaded = res.data?.files || [];
      toast.success(`Uploaded ${uploaded.length} file${uploaded.length > 1 ? 's' : ''}`);
      await load();
      if (uploaded[0]?.secure_url && onSelect) {
        onSelect(uploaded[0].secure_url, uploaded[0]);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 1300,
        background: 'rgba(17,17,15,0.62)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: '#fff', width: '100%', maxWidth: 880, maxHeight: '86vh',
          borderRadius: 12, overflow: 'hidden', display: 'flex', flexDirection: 'column',
          border: '1px solid #e5e7eb',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderBottom: '1px solid #e5e7eb' }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: '#111827' }}>{title}</h3>
            <p style={{ fontSize: 12, color: '#6b7280' }}>Reuse Cloudinary assets or upload new media</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <label style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px',
              background: '#1a1a18', color: '#faf9f6', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer',
            }}>
              <Upload size={13} />
              {uploading ? 'Uploading...' : 'Upload Media'}
              <input type="file" multiple accept="image/*,video/*" onChange={handleUpload} hidden disabled={uploading} />
            </label>
            <button type="button" onClick={onClose} style={{ width: 32, height: 32, borderRadius: '50%', border: '1px solid #e5e7eb', background: '#f9fafb', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Filters */}
        <div style={{ display: 'flex', gap: 10, padding: '12px 18px', borderBottom: '1px solid #f3f4f6', flexWrap: 'wrap', alignItems: 'center', background: '#fafafa' }}>
          <div style={{ position: 'relative', flex: '1 1 200px' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af' }} />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search filename or tag..."
              style={{ width: '100%', padding: '8px 12px 8px 32px', fontSize: 13, border: '1px solid #d1d5db', borderRadius: 8 }}
            />
          </div>
          <select value={folderId} onChange={e => setFolderId(e.target.value)} style={{ padding: '8px 12px', fontSize: 12.5, border: '1px solid #d1d5db', borderRadius: 8 }}>
            <option value="">All Folders</option>
            {folders.map(f => (
              <option key={f.id} value={f.id}>{f.name} ({f.path})</option>
            ))}
          </select>
          <div style={{ display: 'flex', gap: 6 }}>
            {[{ v: 'all', l: 'All' }, { v: 'image', l: 'Images' }, { v: 'video', l: 'Videos' }].map(t => (
              <button
                key={t.v}
                type="button"
                onClick={() => setType(t.v)}
                style={{
                  padding: '7px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                  background: type === t.v ? '#1a1a18' : '#fff',
                  color: type === t.v ? '#fff' : '#374151',
                }}
              >
                {t.l}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        <div style={{ padding: 16, overflowY: 'auto', flex: 1 }}>
          {loading ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
              {Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton" style={{ aspectRatio: '4/3', borderRadius: 8 }} />)}
            </div>
          ) : items.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 48, color: '#6b7280', fontSize: 13 }}>
              No matching media found. Upload a file above to get started.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
              {items.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { onSelect?.(item.url, item); onClose?.(); }}
                  style={{
                    textAlign: 'left', padding: 0, border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden',
                    background: '#fff', cursor: 'pointer', display: 'flex', flexDirection: 'column',
                  }}
                >
                  <div style={{ position: 'relative', aspectRatio: '4/3', width: '100%', background: '#111827' }}>
                    {item.resource_type === 'video' ? (
                      <video src={item.url} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <img src={item.preview_url || item.url} alt={item.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    )}
                    <span style={{
                      position: 'absolute', top: 6, left: 6, background: 'rgba(17,24,39,0.85)', color: '#fff',
                      fontSize: 10, padding: '2px 6px', borderRadius: 4, display: 'inline-flex', alignItems: 'center', gap: 3,
                    }}>
                      {item.resource_type === 'video' ? <Video size={10} /> : <ImageIcon size={10} />}
                      {item.resource_type}
                    </span>
                  </div>
                  <div style={{ padding: '8px 10px' }}>
                    <p style={{ fontSize: 12, fontWeight: 600, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.title}</p>
                    <p style={{ fontSize: 10.5, color: '#6b7280', marginTop: 2 }}>
                      {item.width && item.height ? `${item.width}x${item.height}` : (item.format || '').toUpperCase()}
                      {item.human_size ? ` · ${item.human_size}` : ''}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
