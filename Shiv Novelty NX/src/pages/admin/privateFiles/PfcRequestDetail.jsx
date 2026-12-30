import { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft, Copy, Share2, Mail, QrCode, Ban, RefreshCw, Clock,
  Download, Eye, Check, X, FilePlus2, Trash2, StickyNote, RotateCcw,
  ShieldCheck, Lock, Power, Archive, ExternalLink, AlertCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../utils/api';
import {
  STATUS_OPTIONS,
  STATUS_LABEL_MAP,
  getStatusBadgeStyle,
  formatBytes,
  formatDateTime,
  formatDateOnly,
  formatTimeOnly,
  resolveBackendFileUrl,
  mono,
} from './pfcHelpers';

export default function PfcRequestDetail({ requestId, onBack, onDeleted }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Modals
  const [previewFile, setPreviewFile] = useState(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrBlobUrl, setQrBlobUrl] = useState('');
  const [showMoreModal, setShowMoreModal] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState(null);
  const [showExtendModal, setShowExtendModal] = useState(false);
  const [showRevokeModal, setShowRevokeModal] = useState(false);
  const [noteModal, setNoteModal] = useState(null); // { file }
  const [rejectModal, setRejectModal] = useState(null); // { file }

  // Modal fields
  const [moreDocs, setMoreDocs] = useState([{ label: '', description: '', is_required: true }]);
  const [moreReason, setMoreReason] = useState('');
  const [moreInstructions, setMoreInstructions] = useState('');
  const [moreDueAt, setMoreDueAt] = useState('');
  const [moreSendEmail, setMoreSendEmail] = useState(true);
  const [extendHours, setExtendHours] = useState(48);
  const [extendCustom, setExtendCustom] = useState('');
  const [revokeReason, setRevokeReason] = useState('');
  const [noteText, setNoteText] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [internalNotesDraft, setInternalNotesDraft] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/admin/private-files/requests/${requestId}`);
      setData(res.data);
      setInternalNotesDraft(res.data.request?.internal_notes || '');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load request details');
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    return () => { if (qrBlobUrl) URL.revokeObjectURL(qrBlobUrl); };
  }, [qrBlobUrl]);

  const request = data?.request;
  const requirements = data?.requirements || [];
  const files = data?.files || [];
  const submissions = data?.submissions || [];
  const activity = data?.activity || [];

  const copyLink = async () => {
    if (!request?.upload_url) return toast.error('No active link available.');
    try {
      await navigator.clipboard.writeText(request.upload_url);
      toast.success('Private upload link copied');
    } catch {
      toast.error('Copy failed — please copy manually');
    }
  };

  const runLinkAction = async (action, extra = {}) => {
    setBusy(true);
    try {
      await api.post(`/admin/private-files/requests/${requestId}/link-action`, { action, ...extra });
      toast.success(`Link action "${action}" completed`);
      setShowExtendModal(false);
      setShowRevokeModal(false);
      setRevokeReason('');
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || `Action failed`);
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (status) => {
    try {
      await api.patch(`/admin/private-files/requests/${requestId}`, { status });
      toast.success(`Status set to ${STATUS_LABEL_MAP[status] || status}`);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update status');
    }
  };

  const saveInternalNotes = async () => {
    setSavingNotes(true);
    try {
      await api.patch(`/admin/private-files/requests/${requestId}`, { internal_notes: internalNotesDraft });
      toast.success('Internal notes saved');
      load();
    } catch {
      toast.error('Failed to save notes');
    } finally {
      setSavingNotes(false);
    }
  };

  const sendEmailNow = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/admin/private-files/requests/${requestId}/send-email`, { type: 'resend' });
      toast.success(res.data?.message || 'Email & notification sent');
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send email to customer');
    } finally {
      setBusy(false);
    }
  };

  const openQr = async () => {
    try {
      const res = await api.get(`/admin/private-files/requests/${requestId}/qr?format=png`, { responseType: 'blob' });
      if (qrBlobUrl) URL.revokeObjectURL(qrBlobUrl);
      setQrBlobUrl(URL.createObjectURL(res.data));
      setQrOpen(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Unable to generate QR code');
    }
  };

  const downloadQr = async (format = 'png') => {
    try {
      const res = await api.get(`/admin/private-files/requests/${requestId}/qr?format=${format}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${request.request_code}-qr.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast.error('Failed to download QR code');
    }
  };

  const downloadAllZip = async () => {
    try {
      toast.loading('Preparing ZIP archive…', { id: 'pfc-zip' });
      const res = await api.get(`/admin/private-files/requests/${requestId}/download-all`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${request.request_code}-documents.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('ZIP downloaded', { id: 'pfc-zip' });
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'No files available to download', { id: 'pfc-zip' });
    }
  };

  const fileAction = async (fileId, payload, successMsg) => {
    try {
      await api.patch(`/admin/private-files/files/${fileId}`, payload);
      toast.success(successMsg);
      setNoteModal(null);
      setRejectModal(null);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update file');
    }
  };

  const deleteFile = async (file) => {
    if (!window.confirm(`Delete "${file.original_filename}"? This removes it from private storage.`)) return;
    try {
      await api.delete(`/admin/private-files/files/${file.id}`);
      toast.success('File deleted');
      load();
    } catch {
      toast.error('Failed to delete file');
    }
  };

  const submitRequestMore = async () => {
    const cleanDocs = moreDocs.filter((d) => d.label.trim());
    if (!cleanDocs.length && !replaceTarget) {
      return toast.error('Add at least one requested document.');
    }
    setBusy(true);
    try {
      await api.post(`/admin/private-files/requests/${requestId}/request-more`, {
        requirements: cleanDocs,
        reason: moreReason.trim(),
        instructions: moreInstructions.trim(),
        due_at: moreDueAt ? new Date(moreDueAt).toISOString() : null,
        replace_file_id: replaceTarget?.id || null,
        send_email: moreSendEmail,
      });
      toast.success(moreSendEmail ? 'Additional document request added & customer notified' : 'Additional document request added');
      setShowMoreModal(false);
      setReplaceTarget(null);
      setMoreDocs([{ label: '', description: '', is_required: true }]);
      setMoreReason('');
      setMoreInstructions('');
      setMoreDueAt('');
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to request documents');
    } finally {
      setBusy(false);
    }
  };

  const deleteEntireRequest = async () => {
    if (!window.confirm(`Permanently delete request ${request.request_code} and all associated files?`)) return;
    try {
      await api.delete(`/admin/private-files/requests/${requestId}`);
      toast.success('Request deleted');
      onDeleted?.();
    } catch {
      toast.error('Failed to delete request');
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="skeleton" style={{ height: 64, borderRadius: 6 }} />
        <div className="skeleton" style={{ height: 140, borderRadius: 6 }} />
        <div className="skeleton" style={{ height: 220, borderRadius: 6 }} />
      </div>
    );
  }

  if (!request) {
    return (
      <div style={{ ...mono.card, padding: 32, textAlign: 'center' }}>
        <p style={{ color: '#52525b', marginBottom: 12 }}>Request not found.</p>
        <button onClick={onBack} style={mono.btnSecondary}><ArrowLeft size={14} /> Back</button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Header Bar */}
      <div style={{ ...mono.card, padding: '14px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <button onClick={onBack} style={{ ...mono.btnSecondary, padding: '6px 10px' }}>
            <ArrowLeft size={14} /> Back
          </button>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12, fontWeight: 700, fontFamily: 'monospace', color: '#52525b' }}>{request.request_code}</span>
              <span style={{ ...getStatusBadgeStyle(request.status), fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 3, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                {STATUS_LABEL_MAP[request.status] || request.status}
              </span>
              {request.password_protected && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 10.5, color: '#3f3f46', border: '1px solid #d4d4d8', padding: '2px 6px', borderRadius: 3 }}>
                  <Lock size={10} /> Password
                </span>
              )}
              {request.link_disabled && (
                <span style={{ fontSize: 10.5, color: '#71717a', border: '1px dashed #a1a1aa', padding: '2px 6px', borderRadius: 3 }}>Disabled</span>
              )}
            </div>
            <h2 style={{ margin: '4px 0 0', fontSize: 17, fontWeight: 700, color: '#0a0a0a' }}>{request.title}</h2>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <select
            value={request.raw_status}
            onChange={(e) => updateStatus(e.target.value)}
            style={{ ...mono.input, width: 'auto', fontSize: 12, fontWeight: 600, padding: '7px 10px' }}
            title="Update Request Status"
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <button
            onClick={() => { setReplaceTarget(null); setMoreDocs([{ label: '', description: '', is_required: true }]); setShowMoreModal(true); }}
            style={mono.btnPrimary}
          >
            <FilePlus2 size={14} /> Request More Docs
          </button>
          <button onClick={downloadAllZip} disabled={files.length === 0} style={{ ...mono.btnSecondary, opacity: files.length === 0 ? 0.5 : 1 }}>
            <Archive size={14} /> Download All (ZIP)
          </button>
          <button onClick={deleteEntireRequest} style={{ ...mono.btnSecondary, color: '#52525b' }} title="Delete Request">
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Private Link Control Card */}
      <div style={{ ...mono.card, padding: 18, background: '#0a0a0a', color: '#ffffff', borderColor: '#0a0a0a' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#a1a1aa' }}>
              Private Upload Link (Cryptographically Secured)
            </div>
            <div style={{ fontSize: 11.5, color: '#71717a', marginTop: 2 }}>
              Share manually with the customer. Never exposed on the public website.
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: '#d4d4d8' }}>
            Expires: <strong style={{ color: '#ffffff' }}>{formatDateTime(request.expires_at)}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
          <input
            readOnly
            value={request.upload_url || 'Link revoked — regenerate to create a new private link'}
            style={{
              flex: 1,
              minWidth: 260,
              padding: '9px 12px',
              background: '#18181b',
              border: '1px solid #27272a',
              borderRadius: 4,
              color: request.upload_url ? '#f4f4f5' : '#71717a',
              fontSize: 12.5,
              fontFamily: 'monospace',
            }}
          />
          <button onClick={copyLink} disabled={!request.upload_url} style={{ ...mono.btnSecondary, opacity: request.upload_url ? 1 : 0.4 }}>
            <Copy size={13} /> Copy Link
          </button>
          {request.upload_url && (
            <a href={request.upload_url} target="_blank" rel="noreferrer" style={{ ...mono.btnSecondary, textDecoration: 'none' }}>
              <ExternalLink size={13} /> Open
            </a>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {request.status === 'draft' && (
            <button onClick={() => runLinkAction('activate')} disabled={busy} style={mono.btnSecondary}>
              <Power size={13} /> Activate Link
            </button>
          )}
          {request.upload_url && (
            <button onClick={sendEmailNow} disabled={busy} style={{ ...darkActionBtn, background: '#fafafa', color: '#0a0a0a', borderColor: '#fafafa', fontWeight: 600 }}>
              <Mail size={13} /> Send Email &amp; Notify
            </button>
          )}
          {request.share_helpers?.whatsapp_url && (
            <a href={request.share_helpers.whatsapp_url} target="_blank" rel="noreferrer" style={{ ...darkActionBtn, textDecoration: 'none' }}>
              <Share2 size={13} /> Share on WhatsApp
            </a>
          )}
          {request.share_helpers?.mailto_url && (
            <a href={request.share_helpers.mailto_url} style={{ ...darkActionBtn, textDecoration: 'none' }}>
              <Mail size={13} /> Open Mail App
            </a>
          )}
          {request.upload_url && (
            <button onClick={openQr} style={darkActionBtn}>
              <QrCode size={13} /> Download QR Code
            </button>
          )}
          <button onClick={() => setShowExtendModal(true)} style={darkActionBtn}>
            <Clock size={13} /> Extend Expiration
          </button>
          {!request.revoked_at && (
            <button
              onClick={() => runLinkAction(request.link_disabled ? 'enable' : 'disable')}
              disabled={busy}
              style={darkActionBtn}
            >
              <Power size={13} /> {request.link_disabled ? 'Enable Link' : 'Disable Link'}
            </button>
          )}
          <button
            onClick={() => {
              if (window.confirm('Regenerate link? The old link will stop working immediately.')) {
                runLinkAction('regenerate');
              }
            }}
            disabled={busy}
            style={darkActionBtn}
          >
            <RefreshCw size={13} /> Regenerate Link
          </button>
          {!request.revoked_at && (
            <button onClick={() => setShowRevokeModal(true)} style={{ ...darkActionBtn, borderColor: '#52525b', color: '#e4e4e7' }}>
              <Ban size={13} /> Revoke Link
            </button>
          )}
        </div>
      </div>

      {/* Metadata + Notes Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
        <div style={{ ...mono.card, padding: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#71717a', marginBottom: 10 }}>
            Customer & Request Details
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', rowGap: 7, fontSize: 12.5 }}>
            <span style={{ color: '#71717a' }}>Customer</span><span style={{ fontWeight: 600 }}>{request.customer_name}</span>
            <span style={{ color: '#71717a' }}>Mobile</span><span>{request.customer_mobile}</span>
            <span style={{ color: '#71717a' }}>Email</span><span>{request.customer_email || '—'}</span>
            <span style={{ color: '#71717a' }}>Customer ID</span><span>{request.customer_ref_id || '—'}</span>
            <span style={{ color: '#71717a' }}>Order ID</span><span style={{ fontFamily: 'monospace' }}>{request.order_ref_id || '—'}</span>
            <span style={{ color: '#71717a' }}>Created</span><span>{formatDateTime(request.created_at)}</span>
            <span style={{ color: '#71717a' }}>Link Opened</span><span>{request.open_count > 0 ? `${request.open_count}× (Last: ${formatDateTime(request.last_opened_at)})` : 'Not opened yet'}</span>
            <span style={{ color: '#71717a' }}>Email Sent</span><span>{request.email_sent_count > 0 ? `${request.email_sent_count}× (Last: ${formatDateTime(request.last_emailed_at)})` : 'Not emailed yet'}</span>
            <span style={{ color: '#71717a' }}>User Notified</span><span>{request.last_notified_at ? formatDateTime(request.last_notified_at) : '—'}</span>
            <span style={{ color: '#71717a' }}>Limits</span><span>{request.max_files} files · {request.max_file_size_mb} MB max</span>
            <span style={{ color: '#71717a' }}>Storage Used</span><span>{request.total_files_count} files · {formatBytes(request.total_storage_bytes)}</span>
          </div>
        </div>

        <div style={{ ...mono.card, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#71717a', marginBottom: 6 }}>
              Customer Instructions
            </div>
            <div style={{ fontSize: 12.5, color: '#27272a', background: '#fafafa', border: '1px solid #e4e4e7', borderRadius: 4, padding: 10, whiteSpace: 'pre-wrap', minHeight: 48 }}>
              {request.instructions || 'No custom instructions provided.'}
            </div>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#71717a' }}>
                Internal Admin Notes
              </span>
              <button onClick={saveInternalNotes} disabled={savingNotes} style={{ ...mono.btnSecondary, padding: '3px 9px', fontSize: 11 }}>
                {savingNotes ? 'Saving…' : 'Save Notes'}
              </button>
            </div>
            <textarea
              rows={3}
              value={internalNotesDraft}
              onChange={(e) => setInternalNotesDraft(e.target.value)}
              placeholder="Private internal notes..."
              style={{ ...mono.input, background: '#fafafa', resize: 'vertical' }}
            />
          </div>
        </div>
      </div>

      {/* Required Documents Checklist */}
      <div style={{ ...mono.card, padding: 16 }}>
        <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#71717a', marginBottom: 10 }}>
          Requested Documents ({requirements.length})
        </div>
        {requirements.length === 0 ? (
          <div style={{ fontSize: 12.5, color: '#71717a' }}>General open upload (no specific document checklist configured).</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={mono.th}>Document</th>
                  <th style={mono.th}>Round</th>
                  <th style={mono.th}>Requirement</th>
                  <th style={mono.th}>Status</th>
                  <th style={mono.th}>Deadline / Reason</th>
                </tr>
              </thead>
              <tbody>
                {requirements.map((rq) => (
                  <tr key={rq.id}>
                    <td style={mono.td}>
                      <div style={{ fontWeight: 600 }}>{rq.label}</div>
                      {rq.description && <div style={{ fontSize: 11.5, color: '#71717a' }}>{rq.description}</div>}
                    </td>
                    <td style={mono.td}>
                      <span style={{ fontSize: 11, fontFamily: 'monospace', color: '#52525b' }}>
                        Round {rq.round_number}{rq.is_additional ? ' (Add.)' : ''}
                      </span>
                    </td>
                    <td style={mono.td}>{rq.is_required ? 'Required' : 'Optional'}</td>
                    <td style={mono.td}>
                      <span style={{ ...getStatusBadgeStyle(rq.status), fontSize: 10.5, fontWeight: 600, padding: '2px 7px', borderRadius: 3, textTransform: 'uppercase' }}>
                        {STATUS_LABEL_MAP[rq.status] || rq.status}
                      </span>
                    </td>
                    <td style={mono.td}>
                      {rq.due_at && <div style={{ fontSize: 11.5 }}>Due: {formatDateTime(rq.due_at)}</div>}
                      {rq.admin_reason && <div style={{ fontSize: 11.5, color: '#52525b' }}>{rq.admin_reason}</div>}
                      {!rq.due_at && !rq.admin_reason && '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Uploaded Files Table */}
      <div style={{ ...mono.card, overflow: 'hidden' }}>
        <div style={{ padding: '14px 16px', borderBottom: '1px solid #e4e4e7', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#0a0a0a' }}>
            Uploaded Files ({files.length})
          </div>
          {files.length > 0 && (
            <button onClick={downloadAllZip} style={{ ...mono.btnSecondary, padding: '5px 10px', fontSize: 11.5 }}>
              <Archive size={13} /> Download All as ZIP
            </button>
          )}
        </div>
        {files.length === 0 ? (
          <div style={{ padding: 28, textAlign: 'center', fontSize: 13, color: '#71717a' }}>
            No files uploaded by the customer yet.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={mono.th}>File Name</th>
                  <th style={mono.th}>Format</th>
                  <th style={mono.th}>Size</th>
                  <th style={mono.th}>Date / Time</th>
                  <th style={mono.th}>Batch</th>
                  <th style={mono.th}>Status</th>
                  <th style={mono.th}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {files.map((f) => (
                  <tr key={f.id}>
                    <td style={mono.td}>
                      <div style={{ fontWeight: 600, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={f.original_filename}>
                        {f.original_filename}
                      </div>
                      <div style={{ fontSize: 11, color: '#71717a', display: 'flex', gap: 8, alignItems: 'center', marginTop: 2 }}>
                        {f.requirement_label && <span>For: {f.requirement_label}</span>}
                        {f.scan_status === 'flagged' && (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, color: '#0a0a0a', fontWeight: 600 }}>
                            <AlertCircle size={10} /> Review Flag
                          </span>
                        )}
                      </div>
                      {f.internal_note && (
                        <div style={{ fontSize: 11, color: '#52525b', marginTop: 3, fontStyle: 'italic' }}>Note: {f.internal_note}</div>
                      )}
                      {f.rejection_reason && (
                        <div style={{ fontSize: 11, color: '#3f3f46', marginTop: 2 }}>Reason: {f.rejection_reason}</div>
                      )}
                    </td>
                    <td style={mono.td}>
                      <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', fontFamily: 'monospace' }}>{f.file_extension}</span>
                    </td>
                    <td style={mono.td}>{formatBytes(f.file_size_bytes)}</td>
                    <td style={mono.td}>
                      <div>{formatDateOnly(f.uploaded_at)}</div>
                      <div style={{ fontSize: 11, color: '#71717a' }}>{formatTimeOnly(f.uploaded_at)}</div>
                    </td>
                    <td style={mono.td}>
                      <span style={{ fontSize: 11.5, fontFamily: 'monospace' }}>Batch {f.batch_number}</span>
                      {!f.is_submitted && <div style={{ fontSize: 10.5, color: '#71717a' }}>Draft</div>}
                    </td>
                    <td style={mono.td}>
                      <span style={{ ...getStatusBadgeStyle(f.verification_status), fontSize: 10.5, fontWeight: 600, padding: '2px 7px', borderRadius: 3, textTransform: 'uppercase' }}>
                        {STATUS_LABEL_MAP[f.verification_status] || f.verification_status}
                      </span>
                    </td>
                    <td style={mono.td}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
                        {f.is_previewable && (
                          <button onClick={() => setPreviewFile(f)} style={mono.btnGhost} title="Preview">
                            <Eye size={14} />
                          </button>
                        )}
                        <a href={resolveBackendFileUrl(f.download_url)} download={f.original_filename} style={{ ...mono.btnGhost, textDecoration: 'none' }} title="Download">
                          <Download size={14} />
                        </a>
                        <button onClick={() => fileAction(f.id, { action: 'verify' }, 'File marked verified')} style={mono.btnGhost} title="Mark as Verified">
                          <Check size={14} />
                        </button>
                        <button onClick={() => { setRejectModal(f); setRejectReason(f.rejection_reason || ''); }} style={mono.btnGhost} title="Reject">
                          <X size={14} />
                        </button>
                        <button
                          onClick={() => {
                            setReplaceTarget(f);
                            setMoreDocs([{ label: `Replacement for ${f.original_filename}`, description: '', is_required: true }]);
                            setMoreReason('');
                            setShowMoreModal(true);
                          }}
                          style={mono.btnGhost}
                          title="Request Replacement"
                        >
                          <RotateCcw size={13} />
                        </button>
                        <button onClick={() => { setNoteModal(f); setNoteText(f.internal_note || ''); }} style={mono.btnGhost} title="Add Internal Note">
                          <StickyNote size={13} />
                        </button>
                        <button onClick={() => deleteFile(f)} style={mono.btnGhost} title="Delete">
                          <Trash2 size={13} color="#71717a" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Submission History + Activity Timeline */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <div style={{ ...mono.card, padding: 16 }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#71717a', marginBottom: 10 }}>
            Submission History ({submissions.length})
          </div>
          {submissions.length === 0 ? (
            <div style={{ fontSize: 12.5, color: '#71717a' }}>No finalized submissions yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {submissions.map((s) => (
                <div key={s.id} style={{ padding: 10, background: '#fafafa', border: '1px solid #e4e4e7', borderRadius: 4, fontSize: 12.5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}>
                    <span>Batch #{s.batch_number} · {s.submission_type}</span>
                    <span>{formatDateTime(s.submitted_at || s.created_at)}</span>
                  </div>
                  <div style={{ fontSize: 11.5, color: '#52525b', marginTop: 4 }}>
                    {s.files_count} file(s) · {formatBytes(s.total_bytes)}
                  </div>
                  {s.customer_note && (
                    <div style={{ fontSize: 11.5, color: '#27272a', marginTop: 4, fontStyle: 'italic' }}>"{s.customer_note}"</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ ...mono.card, padding: 16, maxHeight: 380, overflowY: 'auto' }}>
          <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#71717a', marginBottom: 10 }}>
            Activity Timeline ({activity.length})
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {activity.map((ev) => (
              <div key={ev.id} style={{ display: 'flex', gap: 10, paddingBottom: 10, borderBottom: '1px solid #f4f4f5' }}>
                <div style={{ width: 7, height: 7, borderRadius: '50%', background: ev.actor_type === 'admin' ? '#0a0a0a' : ev.actor_type === 'customer' ? '#71717a' : '#d4d4d8', marginTop: 6, flexShrink: 0 }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 12.5, color: '#18181b' }}>{ev.description}</div>
                  <div style={{ fontSize: 11, color: '#71717a', marginTop: 2 }}>
                    {ev.actor_name || ev.actor_type} · {formatDateTime(ev.created_at)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Preview Modal ─────────────────────────────────────────────────── */}
      {previewFile && (
        <Modal title={previewFile.original_filename} onClose={() => setPreviewFile(null)} width={820}>
          {previewFile.file_extension === 'pdf' ? (
            <iframe
              src={resolveBackendFileUrl(previewFile.preview_url)}
              title={previewFile.original_filename}
              style={{ width: '100%', height: '65vh', border: '1px solid #e4e4e7', borderRadius: 4, background: '#fafafa' }}
            />
          ) : (
            <div style={{ display: 'flex', justifyContent: 'center', background: '#fafafa', padding: 12, borderRadius: 4, border: '1px solid #e4e4e7' }}>
              <img
                src={resolveBackendFileUrl(previewFile.preview_url)}
                alt={previewFile.original_filename}
                style={{ maxWidth: '100%', maxHeight: '65vh', objectFit: 'contain' }}
              />
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
            <span style={{ fontSize: 11.5, color: '#71717a' }}>
              <ShieldCheck size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
              Signed temporary preview URL (expires automatically)
            </span>
            <a href={resolveBackendFileUrl(previewFile.download_url)} download={previewFile.original_filename} style={{ ...mono.btnPrimary, textDecoration: 'none' }}>
              <Download size={13} /> Download Original
            </a>
          </div>
        </Modal>
      )}

      {/* ── QR Modal ──────────────────────────────────────────────────────── */}
      {qrOpen && (
        <Modal title={`QR Code — ${request.request_code}`} onClose={() => setQrOpen(false)} width={380}>
          <div style={{ textAlign: 'center' }}>
            {qrBlobUrl && (
              <img src={qrBlobUrl} alt="Private Upload QR Code" style={{ width: 220, height: 220, margin: '0 auto 14px', border: '1px solid #e4e4e7', padding: 10, borderRadius: 4 }} />
            )}
            <p style={{ fontSize: 12, color: '#52525b', marginBottom: 14 }}>
              Scan to open the private upload page directly on any phone camera.
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button onClick={() => downloadQr('png')} style={mono.btnPrimary}><Download size={13} /> PNG</button>
              <button onClick={() => downloadQr('svg')} style={mono.btnSecondary}><Download size={13} /> SVG</button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Request More Documents Modal ──────────────────────────────────── */}
      {showMoreModal && (
        <Modal title={replaceTarget ? `Request Replacement — ${replaceTarget.original_filename}` : 'Request Additional Documents'} onClose={() => setShowMoreModal(false)} width={600}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={mono.label}>Documents Needed</label>
              {moreDocs.map((d, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <input
                    value={d.label}
                    onChange={(e) => setMoreDocs((p) => p.map((x, idx) => (idx === i ? { ...x, label: e.target.value } : x)))}
                    placeholder="Document name"
                    style={mono.input}
                  />
                  <input
                    value={d.description}
                    onChange={(e) => setMoreDocs((p) => p.map((x, idx) => (idx === i ? { ...x, description: e.target.value } : x)))}
                    placeholder="Optional details"
                    style={mono.input}
                  />
                </div>
              ))}
              {!replaceTarget && (
                <button type="button" onClick={() => setMoreDocs((p) => [...p, { label: '', description: '', is_required: true }])} style={{ ...mono.btnSecondary, fontSize: 11.5, padding: '5px 10px' }}>
                  + Add Another Document
                </button>
              )}
            </div>
            <div>
              <label style={mono.label}>Reason</label>
              <input value={moreReason} onChange={(e) => setMoreReason(e.target.value)} placeholder="e.g. Uploaded image was blurry or missing transaction ID" style={mono.input} />
            </div>
            <div>
              <label style={mono.label}>Additional Instructions for Customer</label>
              <textarea rows={2} value={moreInstructions} onChange={(e) => setMoreInstructions(e.target.value)} placeholder="Optional instructions displayed on the upload page" style={mono.input} />
            </div>
            <div>
              <label style={mono.label}>New Deadline (Optional — extends link if later)</label>
              <input type="datetime-local" value={moreDueAt} onChange={(e) => setMoreDueAt(e.target.value)} style={mono.input} />
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#18181b', cursor: 'pointer' }}>
              <input type="checkbox" checked={moreSendEmail} onChange={(e) => setMoreSendEmail(e.target.checked)} />
              Email &amp; notify customer about updated requirements
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button onClick={() => setShowMoreModal(false)} style={mono.btnSecondary}>Cancel</button>
              <button onClick={submitRequestMore} disabled={busy} style={mono.btnPrimary}>Send Requirement Update</button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Extend Expiration Modal ───────────────────────────────────────── */}
      {showExtendModal && (
        <Modal title="Extend Link Expiration" onClose={() => setShowExtendModal(false)} width={420}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <label style={mono.label}>Quick Extend</label>
              <select value={extendHours} onChange={(e) => setExtendHours(Number(e.target.value))} style={mono.input}>
                <option value={24}>+24 hours</option>
                <option value={48}>+48 hours</option>
                <option value={72}>+72 hours (3 days)</option>
                <option value={168}>+7 days</option>
                <option value={720}>+30 days</option>
              </select>
            </div>
            <div>
              <label style={mono.label}>Or Set Exact Expiration Date & Time</label>
              <input type="datetime-local" value={extendCustom} onChange={(e) => setExtendCustom(e.target.value)} style={mono.input} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button onClick={() => setShowExtendModal(false)} style={mono.btnSecondary}>Cancel</button>
              <button
                onClick={() => runLinkAction('extend', extendCustom ? { expires_at: new Date(extendCustom).toISOString() } : { extend_hours: extendHours })}
                disabled={busy}
                style={mono.btnPrimary}
              >
                Update Expiration
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ── Revoke Modal ──────────────────────────────────────────────────── */}
      {showRevokeModal && (
        <Modal title="Revoke Private Link" onClose={() => setShowRevokeModal(false)} width={420}>
          <p style={{ fontSize: 12.5, color: '#3f3f46', marginBottom: 12 }}>
            Revoking immediately disables customer access to this URL. Existing uploaded files remain preserved for admin review.
          </p>
          <label style={mono.label}>Reason (Internal)</label>
          <input value={revokeReason} onChange={(e) => setRevokeReason(e.target.value)} placeholder="e.g. Link shared incorrectly" style={mono.input} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
            <button onClick={() => setShowRevokeModal(false)} style={mono.btnSecondary}>Cancel</button>
            <button onClick={() => runLinkAction('revoke', { reason: revokeReason })} disabled={busy} style={mono.btnPrimary}>Revoke Immediately</button>
          </div>
        </Modal>
      )}

      {/* ── Reject File Modal ─────────────────────────────────────────────── */}
      {rejectModal && (
        <Modal title={`Reject File — ${rejectModal.original_filename}`} onClose={() => setRejectModal(null)} width={420}>
          <label style={mono.label}>Rejection Reason</label>
          <textarea rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Explain why this file was rejected" style={mono.input} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
            <button onClick={() => setRejectModal(null)} style={mono.btnSecondary}>Cancel</button>
            <button onClick={() => fileAction(rejectModal.id, { action: 'reject', rejection_reason: rejectReason }, 'File rejected')} style={mono.btnPrimary}>Confirm Rejection</button>
          </div>
        </Modal>
      )}

      {/* ── Internal Note Modal ───────────────────────────────────────────── */}
      {noteModal && (
        <Modal title={`Internal Note — ${noteModal.original_filename}`} onClose={() => setNoteModal(null)} width={420}>
          <label style={mono.label}>Admin Note (Never Visible to Customer)</label>
          <textarea rows={3} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Add verification remarks or observations..." style={mono.input} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
            <button onClick={() => setNoteModal(null)} style={mono.btnSecondary}>Cancel</button>
            <button onClick={() => fileAction(noteModal.id, { action: 'note', internal_note: noteText }, 'Note saved')} style={mono.btnPrimary}>Save Note</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

const darkActionBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '6px 11px',
  background: '#18181b',
  color: '#e4e4e7',
  border: '1px solid #27272a',
  borderRadius: 4,
  fontSize: 11.5,
  fontWeight: 500,
  cursor: 'pointer',
};

function Modal({ title, onClose, width = 520, children }) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(10,10,10,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: width, background: '#ffffff', border: '1px solid #d4d4d8', borderRadius: 6, overflow: 'hidden', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid #e4e4e7', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0a0a0a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
          <button onClick={onClose} style={{ ...mono.btnGhost, padding: 4 }}><X size={16} /></button>
        </div>
        <div style={{ padding: 16, overflowY: 'auto' }}>{children}</div>
      </div>
    </div>
  );
}
