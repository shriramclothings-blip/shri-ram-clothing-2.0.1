import { useState, useEffect, useCallback } from 'react';
import {
  Search, Upload, FolderPlus, Folder, Trash2, Copy, Image as ImageIcon, Video, Eye, X, CheckCircle, AlertCircle,
} from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';

export default function AdminMediaLibrary() {
  const [items, setItems] = useState([]);
  const [folders, setFolders] = useState([]);
  const [selectedFolder, setSelectedFolder] = useState('');
  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [previewItem, setPreviewItem] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ type, limit: 60 });
      if (selectedFolder) p.set('folder_id', selectedFolder);
      if (search.trim()) p.set('search', search.trim());
      const res = await api.get(`/admin/cloud/library?${p}`);
      setItems(res.data?.items || []);
      setFolders(res.data?.folders || []);
    } catch {
      toast.error('Failed to load Media Library');
    } finally {
      setLoading(false);
    }
  }, [selectedFolder, search, type]);

  useEffect(() => { load(); }, [load]);

  const handleUpload = async (e) => {
    const files = e.target.files;
    if (!files?.length) return;
    setUploading(true);
    try {
      const fd = new FormData();
      for (const f of files) fd.append('files', f);
      if (selectedFolder) fd.append('folder_id', selectedFolder);
      const res = await api.post('/admin/cloud/files/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success(`Uploaded ${(res.data?.files || []).length} asset(s) to Cloudinary`);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateFolder = async (e) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      await api.post('/admin/cloud/folders', { name: newFolderName.trim(), parent_id: selectedFolder || undefined });
      setNewFolderName('');
      toast.success('Folder created');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create folder');
    }
  };

  const handleDeleteUnused = async (item) => {
    if (item.source !== 'cloud_library') {
      return toast.error('Active catalog/banner asset cannot be deleted here');
    }
    if (!confirm(`Delete unused media "${item.title}" permanently from Cloudinary & database?`)) return;
    try {
      await api.delete(`/admin/cloud/library/${item.id}`);
      toast.success('Unused media removed');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete refused — asset may still be in use');
    }
  };

  const copyUrl = async (url) => {
    await navigator.clipboard.writeText(url).catch(() => {});
    toast.success('CDN URL copied');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Top Bar */}
      <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: '#111827' }}>Centralized Media Library</h2>
          <p style={{ fontSize: 12.5, color: '#6b7280', marginTop: 2 }}>
            Manage Cloudinary images &amp; videos, folders, dimensions, reuse status, and safe cleanup.
          </p>
        </div>
        <label style={{
          display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 16px',
          background: '#1a1a18', color: '#faf9f6', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer',
        }}>
          <Upload size={14} />
          {uploading ? 'Uploading...' : 'Upload Images / Videos'}
          <input type="file" multiple accept="image/*,video/*" onChange={handleUpload} hidden disabled={uploading} />
        </label>
      </div>

      {/* Filters & Folder Controls */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 260px) minmax(0, 1fr)', gap: 16, alignItems: 'start' }} className="media-lib-grid">
        {/* Folders Sidebar */}
        <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 14 }}>
          <p style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>Folders</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 14 }}>
            <button
              type="button"
              onClick={() => setSelectedFolder('')}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, border: 'none', textAlign: 'left',
                background: !selectedFolder ? '#f5f0e8' : 'transparent', color: '#111827', fontWeight: !selectedFolder ? 700 : 500, fontSize: 13, cursor: 'pointer',
              }}
            >
              <Folder size={14} color="#8c6d46" /> All Media Assets
            </button>
            {folders.map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSelectedFolder(String(f.id))}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, border: 'none', textAlign: 'left',
                  background: String(selectedFolder) === String(f.id) ? '#f5f0e8' : 'transparent',
                  color: '#111827', fontWeight: String(selectedFolder) === String(f.id) ? 700 : 500, fontSize: 13, cursor: 'pointer',
                }}
              >
                <Folder size={14} color="#8c6d46" /> {f.name}
              </button>
            ))}
          </div>

          <form onSubmit={handleCreateFolder} style={{ display: 'flex', gap: 6 }}>
            <input
              value={newFolderName}
              onChange={e => setNewFolderName(e.target.value)}
              placeholder="New folder..."
              style={{ flex: 1, padding: '7px 10px', fontSize: 12, border: '1px solid #d1d5db', borderRadius: 7 }}
            />
            <button type="submit" title="Create folder" style={{ padding: '7px 10px', background: '#1a1a18', color: '#fff', border: 'none', borderRadius: 7, cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
              <FolderPlus size={14} />
            </button>
          </form>
        </div>

        {/* Asset Grid */}
        <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 16 }}>
          <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af' }} />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search assets by name or URL..."
                style={{ width: '100%', padding: '8px 12px 8px 32px', fontSize: 13, border: '1px solid #d1d5db', borderRadius: 8 }}
              />
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {[{ v: 'all', l: 'All Types' }, { v: 'image', l: 'Images' }, { v: 'video', l: 'Videos' }].map(t => (
                <button
                  key={t.v}
                  type="button"
                  onClick={() => setType(t.v)}
                  style={{
                    padding: '7px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                    background: type === t.v ? '#1a1a18' : '#fff', color: type === t.v ? '#fff' : '#374151',
                  }}
                >
                  {t.l}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
              {Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton" style={{ aspectRatio: '4/3', borderRadius: 8 }} />)}
            </div>
          ) : items.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 48, color: '#6b7280', fontSize: 13 }}>
              No media assets match your current filters.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 14 }}>
              {items.map(item => (
                <div key={item.id} style={{ border: '1px solid #e5e7eb', borderRadius: 10, overflow: 'hidden', background: '#fff', display: 'flex', flexDirection: 'column' }}>
                  <div style={{ position: 'relative', aspectRatio: '4/3', background: '#111827' }}>
                    {item.resource_type === 'video' ? (
                      <video src={item.url} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <img src={item.preview_url || item.url} alt={item.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    )}
                    <span style={{
                      position: 'absolute', top: 6, left: 6, background: 'rgba(17,24,39,0.85)', color: '#fff',
                      fontSize: 10, fontWeight: 600, padding: '2px 7px', borderRadius: 5, display: 'inline-flex', alignItems: 'center', gap: 4,
                    }}>
                      {item.resource_type === 'video' ? <Video size={10} /> : <ImageIcon size={10} />}
                      {item.resource_type}
                    </span>
                    <span style={{
                      position: 'absolute', bottom: 6, right: 6,
                      background: item.is_unused ? 'rgba(245,158,11,0.92)' : 'rgba(22,163,74,0.92)',
                      color: '#fff', fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 5,
                      display: 'inline-flex', alignItems: 'center', gap: 3,
                    }}>
                      {item.is_unused ? <AlertCircle size={10} /> : <CheckCircle size={10} />}
                      {item.is_unused ? 'Unused' : 'In Use'}
                    </span>
                  </div>
                  <div style={{ padding: 10, flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <p style={{ fontSize: 12.5, fontWeight: 600, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.title}</p>
                    <p style={{ fontSize: 11, color: '#6b7280' }}>
                      {item.width && item.height ? `${item.width}x${item.height}` : (item.format || '').toUpperCase()}
                      {item.human_size ? ` · ${item.human_size}` : ''}
                    </p>
                    <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 4 }}>
                      <button type="button" onClick={() => setPreviewItem(item)} title="Preview" style={{ flex: 1, padding: '6px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', fontSize: 11, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                        <Eye size={12} /> Preview
                      </button>
                      <button type="button" onClick={() => copyUrl(item.url)} title="Copy URL" style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                        <Copy size={12} />
                      </button>
                      {item.source === 'cloud_library' && item.is_unused && (
                        <button type="button" onClick={() => handleDeleteUnused(item)} title="Delete unused" style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #fecaca', background: '#fef2f2', color: '#dc2626', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Preview Modal */}
      {previewItem && (
        <div onClick={() => setPreviewItem(null)} style={{ position: 'fixed', inset: 0, zIndex: 1300, background: 'rgba(0,0,0,0.68)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: '#fff', maxWidth: 640, width: '100%', borderRadius: 12, overflow: 'hidden' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderBottom: '1px solid #e5e7eb' }}>
              <span style={{ fontWeight: 700, fontSize: 14, color: '#111827' }}>{previewItem.title}</span>
              <button type="button" onClick={() => setPreviewItem(null)} style={{ border: 'none', background: 'none', cursor: 'pointer' }}><X size={18} /></button>
            </div>
            <div style={{ background: '#111827', maxHeight: 420, display: 'flex', justifyContent: 'center' }}>
              {previewItem.resource_type === 'video' ? (
                <video src={previewItem.url} controls style={{ maxWidth: '100%', maxHeight: 420 }} />
              ) : (
                <img src={previewItem.url} alt={previewItem.title} style={{ maxWidth: '100%', maxHeight: 420, objectFit: 'contain' }} />
              )}
            </div>
            <div style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 12, color: '#4b5563' }}>
              <span>Used in: {previewItem.used_in?.length ? previewItem.used_in.join(', ') : 'Unused'}</span>
              <button type="button" onClick={() => copyUrl(previewItem.url)} style={{ padding: '7px 14px', borderRadius: 7, background: '#1a1a18', color: '#fff', border: 'none', fontWeight: 600, cursor: 'pointer' }}>
                Copy CDN Link
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @media (max-width: 820px) {
          .media-lib-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
