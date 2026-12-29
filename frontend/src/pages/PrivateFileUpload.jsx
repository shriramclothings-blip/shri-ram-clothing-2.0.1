import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import {
  UploadCloud, Camera, FileText, Image as ImageIcon, Film, Archive,
  CheckCircle2, AlertCircle, Lock, Trash2, RotateCw, ShieldCheck, X,
} from 'lucide-react';
import privateUploadApi from '../utils/privateUploadApi';

const CHUNK_THRESHOLD_BYTES = 6 * 1024 * 1024; // 6 MB -> resumable chunked upload
const CHUNK_SIZE_BYTES = 4 * 1024 * 1024;      // 4 MB chunks

function formatSize(bytes) {
  const n = Number(bytes || 0);
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileIcon(ext) {
  const e = String(ext || '').toLowerCase();
  if (['jpg', 'jpeg', 'png', 'webp', 'heic'].includes(e)) return ImageIcon;
  if (['mp4', 'mov'].includes(e)) return Film;
  if (['zip', 'rar'].includes(e)) return Archive;
  return FileText;
}

function isImageExt(ext) {
  return ['jpg', 'jpeg', 'png', 'webp'].includes(String(ext || '').toLowerCase());
}

function getExt(name) {
  const parts = String(name || '').toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() : '';
}

export default function PrivateFileUpload() {
  const { token } = useParams();
  const storageKey = token ? `pfc_sess_${token.slice(0, 12)}` : '';

  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null); // { code, message }
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [passwordTitle, setPasswordTitle] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  const [request, setRequest] = useState(null);
  const [completed, setCompleted] = useState(false);
  const [submittedBanner, setSubmittedBanner] = useState('');

  // Local queue: [{ id, file, name, ext, size, previewUrl, requirementId, status: 'ready'|'uploading'|'done'|'error', progress, error }]
  const [queue, setQueue] = useState([]);
  const [selectedReqId, setSelectedReqId] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [customerNote, setCustomerNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [globalError, setGlobalError] = useState('');

  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);

  const getSessionHeaders = useCallback(() => {
    try {
      const s = storageKey ? sessionStorage.getItem(storageKey) : '';
      return s ? { 'x-upload-session': s } : {};
    } catch {
      return {};
    }
  }, [storageKey]);

  const loadContext = useCallback(async (track = true) => {
    if (!token) {
      setErrorState({ code: 'INVALID_LINK', message: 'Invalid upload link.' });
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorState(null);
    try {
      const res = await privateUploadApi.get(
        `/public-upload/${encodeURIComponent(token)}${track ? '' : '?track=0'}`,
        { headers: getSessionHeaders() }
      );
      if (res.data?.password_required) {
        setPasswordRequired(true);
        setPasswordTitle(res.data.title || 'Protected Upload');
        setRequest(null);
      } else {
        setPasswordRequired(false);
        setCompleted(Boolean(res.data.completed));
        setRequest(res.data.request);
      }
    } catch (err) {
      const data = err.response?.data;
      setErrorState({
        code: data?.code || 'UNAVAILABLE',
        message: data?.message || 'This upload link is invalid, expired, or unavailable.',
      });
    } finally {
      setLoading(false);
    }
  }, [token, getSessionHeaders]);

  useEffect(() => {
    loadContext(true);
  }, [loadContext]);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      queue.forEach((item) => {
        if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
      });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleUnlock = async (e) => {
    e.preventDefault();
    if (!passwordInput.trim()) return setPasswordError('Please enter the password.');
    setUnlocking(true);
    setPasswordError('');
    try {
      const res = await privateUploadApi.post(`/public-upload/${encodeURIComponent(token)}/unlock`, {
        password: passwordInput.trim(),
      });
      if (res.data?.session_token) {
        sessionStorage.setItem(storageKey, res.data.session_token);
        setPasswordInput('');
        await loadContext(true);
      }
    } catch (err) {
      setPasswordError(err.response?.data?.message || 'Incorrect password.');
    } finally {
      setUnlocking(false);
    }
  };

  const addFilesToQueue = (fileList, forcedReqId = '') => {
    if (!request || !fileList?.length) return;
    setGlobalError('');
    const allowed = (request.allowed_extensions || []).map((x) => String(x).toLowerCase());
    const maxBytes = Number(request.max_file_size_mb || 25) * 1024 * 1024;
    const reqId = forcedReqId || selectedReqId || '';

    const additions = [];
    const warnings = [];

    for (const file of Array.from(fileList)) {
      const ext = getExt(file.name);
      if (allowed.length && !allowed.includes(ext)) {
        warnings.push(`"${file.name}" — format .${ext || '?'} is not permitted.`);
        continue;
      }
      if (file.size > maxBytes) {
        warnings.push(`"${file.name}" exceeds the ${request.max_file_size_mb} MB limit.`);
        continue;
      }
      additions.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
        file,
        name: file.name,
        ext,
        size: file.size,
        previewUrl: isImageExt(ext) ? URL.createObjectURL(file) : null,
        requirementId: reqId,
        status: 'ready',
        progress: 0,
        error: '',
      });
    }

    if (warnings.length) setGlobalError(warnings.join(' '));
    if (additions.length) {
      setQueue((prev) => [...prev, ...additions]);
    }
    if (!forcedReqId) setSelectedReqId('');
  };

  const removeQueuedFile = (id) => {
    setQueue((prev) => {
      const target = prev.find((x) => x.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((x) => x.id !== id);
    });
  };

  const uploadSingleItem = async (item) => {
    setQueue((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'uploading', progress: 0, error: '' } : x)));
    const headers = getSessionHeaders();

    try {
      if (item.file.size > CHUNK_THRESHOLD_BYTES) {
        // Resumable chunked upload for large files
        const totalChunks = Math.ceil(item.file.size / CHUNK_SIZE_BYTES);
        const initRes = await privateUploadApi.post(
          `/public-upload/${encodeURIComponent(token)}/upload/init`,
          {
            filename: item.file.name,
            mime_type: item.file.type || '',
            size_bytes: item.file.size,
            total_chunks: totalChunks,
            requirement_id: item.requirementId || null,
          },
          { headers }
        );
        const uploadId = initRes.data.upload_id;

        for (let i = 0; i < totalChunks; i++) {
          const start = i * CHUNK_SIZE_BYTES;
          const end = Math.min(item.file.size, start + CHUNK_SIZE_BYTES);
          const blob = item.file.slice(start, end);
          const fd = new FormData();
          fd.append('chunk', blob, `chunk_${i}`);
          fd.append('chunk_index', String(i));

          await privateUploadApi.post(
            `/public-upload/${encodeURIComponent(token)}/upload/${uploadId}/chunk`,
            fd,
            {
              headers,
              onUploadProgress: (evt) => {
                const chunkRatio = evt.total ? evt.loaded / evt.total : 1;
                const overall = Math.round(((i + chunkRatio) / totalChunks) * 95);
                setQueue((prev) => prev.map((x) => (x.id === item.id ? { ...x, progress: overall } : x)));
              },
            }
          );
        }

        await privateUploadApi.post(
          `/public-upload/${encodeURIComponent(token)}/upload/${uploadId}/complete`,
          {},
          { headers }
        );
      } else {
        // Direct multipart upload
        const fd = new FormData();
        fd.append('files', item.file, item.file.name);
        if (item.requirementId) fd.append('requirement_id', item.requirementId);

        await privateUploadApi.post(
          `/public-upload/${encodeURIComponent(token)}/upload`,
          fd,
          {
            headers,
            onUploadProgress: (evt) => {
              const pct = evt.total ? Math.min(99, Math.round((evt.loaded / evt.total) * 100)) : 50;
              setQueue((prev) => prev.map((x) => (x.id === item.id ? { ...x, progress: pct } : x)));
            },
          }
        );
      }

      setQueue((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'done', progress: 100, error: '' } : x)));
      return true;
    } catch (err) {
      const msg = err.response?.data?.message || 'Upload failed. Please retry.';
      setQueue((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'error', error: msg } : x)));
      return false;
    }
  };

  const handleUploadQueue = async () => {
    const pending = queue.filter((x) => x.status === 'ready' || x.status === 'error');
    if (!pending.length) return;
    setGlobalError('');
    for (const item of pending) {
      await uploadSingleItem(item);
    }
    // Refresh server file list (without incrementing open count)
    await loadContext(false);
    setQueue((prev) => prev.filter((x) => {
      if (x.status === 'done') {
        if (x.previewUrl) URL.revokeObjectURL(x.previewUrl);
        return false;
      }
      return true;
    }));
  };

  const handleRemoveServerFile = async (fileId) => {
    try {
      await privateUploadApi.delete(`/public-upload/${encodeURIComponent(token)}/files/${fileId}`, {
        headers: getSessionHeaders(),
      });
      await loadContext(false);
    } catch (err) {
      setGlobalError(err.response?.data?.message || 'Unable to remove file.');
    }
  };

  const handleSubmit = async () => {
    setGlobalError('');
    setSubmittedBanner('');

    // First upload any remaining ready files in the queue
    const unsent = queue.filter((x) => x.status === 'ready' || x.status === 'error');
    if (unsent.length > 0) {
      for (const item of unsent) {
        const ok = await uploadSingleItem(item);
        if (!ok) {
          setGlobalError('One or more files failed to upload. Please retry or remove them before submitting.');
          return;
        }
      }
      setQueue((prev) => {
        prev.forEach((x) => { if (x.previewUrl) URL.revokeObjectURL(x.previewUrl); });
        return [];
      });
    }

    setSubmitting(true);
    try {
      const res = await privateUploadApi.post(
        `/public-upload/${encodeURIComponent(token)}/submit`,
        { note: customerNote.trim() },
        { headers: getSessionHeaders() }
      );
      setRequest(res.data.request);
      setCustomerNote('');
      setSubmittedBanner(res.data.message || 'Documents submitted securely. Thank you!');
    } catch (err) {
      setGlobalError(err.response?.data?.message || 'Failed to submit documents.');
    } finally {
      setSubmitting(false);
    }
  };

  const acceptString = (request?.allowed_extensions || []).map((e) => `.${e}`).join(',');
  const serverFiles = request?.uploaded_files || [];
  const pendingDraftFiles = serverFiles.filter((f) => !f.is_submitted);
  const submittedFiles = serverFiles.filter((f) => f.is_submitted);
  const isUploadingAny = queue.some((x) => x.status === 'uploading');
  const canSubmit = !isUploadingAny && !submitting && (pendingDraftFiles.length > 0 || queue.some((x) => x.status === 'ready'));

  return (
    <div style={pageStyles.shell}>
      <div style={pageStyles.card}>
        {/* Minimal Brand Header — NO menus, NO links, NO public site navigation */}
        <header style={pageStyles.header}>
          <img
            src="/logo.png"
            alt="Shri Ram Clothings"
            style={{ width: 34, height: 34, objectFit: 'contain', borderRadius: 4 }}
            onError={(e) => { e.currentTarget.style.display = 'none'; }}
          />
          <div>
            <div style={{ fontSize: 13.5, fontWeight: 700, letterSpacing: '0.08em', color: '#0a0a0a', textTransform: 'uppercase' }}>
              Shri Ram Clothings
            </div>
            <div style={{ fontSize: 11, color: '#71717a', display: 'flex', alignItems: 'center', gap: 4 }}>
              <ShieldCheck size={11} /> Secure Private File Upload
            </div>
          </div>
        </header>

        <main style={{ padding: '24px 20px' }}>
          {loading ? (
            <div style={{ padding: '40px 0', textAlign: 'center', color: '#71717a', fontSize: 13 }}>
              Verifying secure upload link…
            </div>
          ) : errorState ? (
            <div style={{ padding: '32px 12px', textAlign: 'center' }}>
              <AlertCircle size={36} color="#18181b" style={{ margin: '0 auto 12px', display: 'block' }} />
              <h1 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 700, color: '#0a0a0a' }}>
                {errorState.code === 'EXPIRED'
                  ? 'Link Expired'
                  : errorState.code === 'REVOKED'
                    ? 'Link Revoked'
                    : errorState.code === 'DISABLED'
                      ? 'Link Temporarily Disabled'
                      : 'Link Unavailable'}
              </h1>
              <p style={{ margin: 0, fontSize: 13.5, color: '#52525b', lineHeight: 1.55 }}>{errorState.message}</p>
            </div>
          ) : passwordRequired ? (
            <form onSubmit={handleUnlock} style={{ maxWidth: 340, margin: '20px auto', textAlign: 'center' }}>
              <Lock size={28} color="#0a0a0a" style={{ margin: '0 auto 10px', display: 'block' }} />
              <h1 style={{ margin: '0 0 6px', fontSize: 18, fontWeight: 700, color: '#0a0a0a' }}>{passwordTitle}</h1>
              <p style={{ margin: '0 0 18px', fontSize: 13, color: '#52525b' }}>
                This private upload link is password protected. Enter the password shared with you.
              </p>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter password"
                style={{ ...pageStyles.input, marginBottom: 10 }}
                autoFocus
              />
              {passwordError && <div style={{ fontSize: 12, color: '#18181b', background: '#f4f4f5', border: '1px solid #d4d4d8', padding: '7px 10px', borderRadius: 4, marginBottom: 10 }}>{passwordError}</div>}
              <button type="submit" disabled={unlocking} style={{ ...pageStyles.btnPrimary, width: '100%' }}>
                {unlocking ? 'Verifying…' : 'Unlock Upload Page'}
              </button>
            </form>
          ) : completed ? (
            <div style={{ padding: '32px 12px', textAlign: 'center' }}>
              <CheckCircle2 size={38} color="#0a0a0a" style={{ margin: '0 auto 12px', display: 'block' }} />
              <h1 style={{ margin: '0 0 8px', fontSize: 19, fontWeight: 700, color: '#0a0a0a' }}>Submission Completed</h1>
              <p style={{ margin: 0, fontSize: 13.5, color: '#52525b', lineHeight: 1.55 }}>
                All required documents for "{request?.title}" have been received and verified. You may close this window.
              </p>
            </div>
          ) : request ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Title & Instructions */}
              <div>
                <h1 style={{ margin: '0 0 6px', fontSize: 21, fontWeight: 700, color: '#0a0a0a', letterSpacing: '-0.01em' }}>
                  {request.title}
                </h1>
                {request.instructions && (
                  <p style={{ margin: 0, fontSize: 13.5, color: '#3f3f46', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
                    {request.instructions}
                  </p>
                )}
                <div style={{ marginTop: 10, fontSize: 11.5, color: '#71717a', display: 'flex', flexWrap: 'wrap', gap: 12 }}>
                  <span>Max {request.max_files} files</span>
                  <span>Up to {request.max_file_size_mb} MB each</span>
                  {request.expires_at && (
                    <span>Valid until {new Date(request.expires_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                  )}
                </div>
              </div>

              {submittedBanner && (
                <div style={{ padding: '12px 14px', background: '#0a0a0a', color: '#ffffff', borderRadius: 4, fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CheckCircle2 size={16} />
                  <span>{submittedBanner}</span>
                </div>
              )}

              {globalError && (
                <div style={{ padding: '10px 12px', background: '#f4f4f5', color: '#0a0a0a', border: '1px solid #18181b', borderRadius: 4, fontSize: 12.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span>{globalError}</span>
                  <button onClick={() => setGlobalError('')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2 }}><X size={14} /></button>
                </div>
              )}

              {/* Required Documents Checklist */}
              {Array.isArray(request.requirements) && request.requirements.length > 0 && (
                <section style={{ border: '1px solid #e4e4e7', borderRadius: 6, overflow: 'hidden' }}>
                  <div style={{ padding: '10px 14px', background: '#fafafa', borderBottom: '1px solid #e4e4e7', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#52525b' }}>
                    Required Documents
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {request.requirements.map((rq) => {
                      const isDone = rq.status === 'uploaded' || rq.status === 'verified';
                      const isNeedsAction = rq.status === 'rejected' || rq.status === 'replacement_requested' || rq.is_additional;
                      return (
                        <div
                          key={rq.id}
                          style={{
                            padding: '12px 14px',
                            borderBottom: '1px solid #f4f4f5',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 10,
                            flexWrap: 'wrap',
                            background: selectedReqId === rq.id ? '#fafafa' : '#ffffff',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 600, color: '#0a0a0a', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <span>{rq.label}</span>
                              <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', padding: '1px 6px', borderRadius: 2, border: rq.is_required ? '1px solid #0a0a0a' : '1px solid #d4d4d8', color: rq.is_required ? '#0a0a0a' : '#71717a' }}>
                                {rq.is_required ? 'Required' : 'Optional'}
                              </span>
                              {rq.is_additional && !isDone && (
                                <span style={{ fontSize: 10, fontWeight: 700, background: '#0a0a0a', color: '#fff', padding: '1px 6px', borderRadius: 2, textTransform: 'uppercase' }}>
                                  Requested
                                </span>
                              )}
                            </div>
                            {rq.description && <div style={{ fontSize: 12, color: '#71717a', marginTop: 2 }}>{rq.description}</div>}
                            {rq.admin_reason && isNeedsAction && (
                              <div style={{ fontSize: 12, color: '#18181b', marginTop: 3, fontWeight: 500 }}>Note: {rq.admin_reason}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedReqId(rq.id);
                              fileInputRef.current?.click();
                            }}
                            style={{ ...pageStyles.btnSecondary, fontSize: 11.5, padding: '5px 10px' }}
                          >
                            {isDone ? 'Add More' : 'Upload'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Drag & Drop + Mobile Upload Zone */}
              <section
                onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  addFilesToQueue(e.dataTransfer.files);
                }}
                style={{
                  border: dragActive ? '2px solid #0a0a0a' : '1.5px dashed #a1a1aa',
                  borderRadius: 6,
                  padding: '26px 16px',
                  textAlign: 'center',
                  background: dragActive ? '#f4f4f5' : '#fafafa',
                  transition: 'background 0.15s, border-color 0.15s',
                }}
              >
                <UploadCloud size={28} color="#18181b" style={{ margin: '0 auto 10px', display: 'block' }} />
                <div style={{ fontSize: 14, fontWeight: 600, color: '#0a0a0a', marginBottom: 4 }}>
                  Drop files here or choose from your device
                </div>
                <div style={{ fontSize: 11.5, color: '#71717a', marginBottom: 14 }}>
                  Allowed: {(request.allowed_extensions || []).map((e) => e.toUpperCase()).join(', ')}
                </div>

                {selectedReqId && (() => {
                  const activeReq = (request.requirements || []).find((x) => x.id === selectedReqId);
                  return activeReq ? (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginBottom: 12, padding: '4px 10px', background: '#ffffff', border: '1px solid #0a0a0a', borderRadius: 3, fontSize: 11.5, color: '#0a0a0a' }}>
                      <span>Attaching to: <strong>{activeReq.label}</strong></span>
                      <button type="button" onClick={() => setSelectedReqId('')} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, display: 'flex' }} title="Clear selection"><X size={12} /></button>
                    </div>
                  ) : null;
                })()}

                {/* Hidden inputs for gallery/file picker and mobile camera capture */}
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={acceptString}
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    addFilesToQueue(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    addFilesToQueue(e.target.files);
                    e.target.value = '';
                  }}
                />

                <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => fileInputRef.current?.click()} style={pageStyles.btnPrimary}>
                    <UploadCloud size={14} /> Select Files
                  </button>
                  <button type="button" onClick={() => cameraInputRef.current?.click()} style={pageStyles.btnSecondary}>
                    <Camera size={14} /> Take Photo
                  </button>
                </div>
              </section>

              {/* Selected Local Files Queue */}
              {queue.length > 0 && (
                <section style={{ border: '1px solid #e4e4e7', borderRadius: 6, overflow: 'hidden' }}>
                  <div style={{ padding: '9px 14px', background: '#fafafa', borderBottom: '1px solid #e4e4e7', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#52525b' }}>
                      Selected Files ({queue.length})
                    </span>
                    <button
                      type="button"
                      disabled={isUploadingAny}
                      onClick={handleUploadQueue}
                      style={{ ...pageStyles.btnSecondary, fontSize: 11.5, padding: '4px 10px' }}
                    >
                      Upload Now
                    </button>
                  </div>
                  {queue.map((item) => {
                    const Icon = getFileIcon(item.ext);
                    return (
                      <div key={item.id} style={{ padding: '10px 14px', borderBottom: '1px solid #f4f4f5', display: 'flex', alignItems: 'center', gap: 12 }}>
                        {item.previewUrl ? (
                          <img src={item.previewUrl} alt={item.name} style={{ width: 42, height: 42, objectFit: 'cover', borderRadius: 3, border: '1px solid #e4e4e7', flexShrink: 0 }} />
                        ) : (
                          <div style={{ width: 42, height: 42, borderRadius: 3, background: '#f4f4f5', border: '1px solid #e4e4e7', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                            <Icon size={18} color="#3f3f46" />
                          </div>
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#0a0a0a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.name}</div>
                          <div style={{ fontSize: 11.5, color: '#71717a' }}>
                            {formatSize(item.size)} · {item.status === 'uploading' ? `Uploading ${item.progress}%` : item.status === 'error' ? item.error : item.status === 'done' ? 'Uploaded' : 'Ready to upload'}
                          </div>
                          {item.status === 'uploading' && (
                            <div style={{ height: 4, background: '#e4e4e7', borderRadius: 2, marginTop: 6, overflow: 'hidden' }}>
                              <div style={{ width: `${item.progress}%`, height: '100%', background: '#0a0a0a', transition: 'width 0.15s' }} />
                            </div>
                          )}
                        </div>
                        {item.status === 'error' && (
                          <button type="button" onClick={() => uploadSingleItem(item)} style={pageStyles.iconBtn} title="Retry upload">
                            <RotateCw size={15} />
                          </button>
                        )}
                        {item.status !== 'uploading' && (
                          <button type="button" onClick={() => removeQueuedFile(item.id)} style={pageStyles.iconBtn} title="Remove file">
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </section>
              )}

              {/* Uploaded Draft Files (Removable Before Final Submit) */}
              {pendingDraftFiles.length > 0 && (
                <section style={{ border: '1px solid #d4d4d8', borderRadius: 6, overflow: 'hidden' }}>
                  <div style={{ padding: '9px 14px', background: '#f4f4f5', borderBottom: '1px solid #d4d4d8', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#18181b' }}>
                    Uploaded — Ready to Submit ({pendingDraftFiles.length})
                  </div>
                  {pendingDraftFiles.map((f) => {
                    const Icon = getFileIcon(f.file_extension);
                    return (
                      <div key={f.id} style={{ padding: '10px 14px', borderBottom: '1px solid #f4f4f5', display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Icon size={16} color="#0a0a0a" />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.original_filename}</div>
                          <div style={{ fontSize: 11, color: '#71717a' }}>{formatSize(f.file_size_bytes)} · Uploaded</div>
                        </div>
                        <button type="button" onClick={() => handleRemoveServerFile(f.id)} style={pageStyles.iconBtn} title="Remove before submission">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    );
                  })}
                </section>
              )}

              {/* Submit Bar */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <textarea
                  rows={2}
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="Optional note for Shri Ram Clothings (e.g. transaction reference)"
                  style={{ ...pageStyles.input, resize: 'vertical' }}
                />
                <button
                  type="button"
                  disabled={!canSubmit}
                  onClick={handleSubmit}
                  style={{ ...pageStyles.btnPrimary, padding: '12px 18px', fontSize: 13.5, opacity: canSubmit ? 1 : 0.45, cursor: canSubmit ? 'pointer' : 'not-allowed' }}
                >
                  {submitting ? 'Submitting Securely…' : isUploadingAny ? 'Uploading Files…' : 'Submit Documents'}
                </button>
              </div>

              {/* Previously Submitted Files (Read-Only Preserved History) */}
              {submittedFiles.length > 0 && (
                <section style={{ borderTop: '1px solid #e4e4e7', paddingTop: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#71717a', marginBottom: 8 }}>
                    Previously Submitted Files ({submittedFiles.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {submittedFiles.map((f) => (
                      <div key={f.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, padding: '8px 10px', background: '#fafafa', border: '1px solid #e4e4e7', borderRadius: 4, gap: 8 }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>{f.original_filename}</span>
                        <span style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', color: '#52525b', flexShrink: 0 }}>
                          Batch {f.batch_number} · {f.verification_status === 'verified' ? 'Verified' : f.verification_status === 'rejected' ? 'Rejected' : f.verification_status === 'replacement_requested' ? 'Replace' : 'Received'}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : null}
        </main>

        <footer style={{ padding: '12px 20px', borderTop: '1px solid #f4f4f5', fontSize: 11, color: '#a1a1aa', textAlign: 'center' }}>
          Private encrypted document transfer · Shri Ram Clothings
        </footer>
      </div>
    </div>
  );
}

const pageStyles = {
  shell: {
    minHeight: '100vh',
    background: '#f4f4f5',
    display: 'flex',
    alignItems: 'flex-start',
    justifyContent: 'center',
    padding: '28px 14px',
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
  },
  card: {
    width: '100%',
    maxWidth: 640,
    background: '#ffffff',
    border: '1px solid #e4e4e7',
    borderRadius: 6,
    overflow: 'hidden',
  },
  header: {
    padding: '16px 20px',
    borderBottom: '1px solid #e4e4e7',
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    background: '#ffffff',
  },
  input: {
    width: '100%',
    boxSizing: 'border-box',
    padding: '10px 12px',
    border: '1px solid #d4d4d8',
    borderRadius: 4,
    fontSize: 13.5,
    color: '#0a0a0a',
    background: '#ffffff',
    outline: 'none',
    fontFamily: 'inherit',
  },
  btnPrimary: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    padding: '9px 16px',
    background: '#0a0a0a',
    color: '#ffffff',
    border: '1px solid #0a0a0a',
    borderRadius: 4,
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
  btnSecondary: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    padding: '9px 14px',
    background: '#ffffff',
    color: '#0a0a0a',
    border: '1px solid #d4d4d8',
    borderRadius: 4,
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
  },
  iconBtn: {
    background: 'none',
    border: 'none',
    color: '#52525b',
    cursor: 'pointer',
    padding: 6,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
};
