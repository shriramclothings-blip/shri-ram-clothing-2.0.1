import React, { useEffect, useState } from 'react';
import {
  X, Download, Printer, RefreshCw, ShieldAlert, CheckCircle2,
  Ban, Copy, ExternalLink, FileSpreadsheet, Image as ImageIcon, History, Send,
} from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import Cr80CardRenderer from './Cr80CardRenderer';

const STATUS_BADGE = {
  active: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  pending_approval: 'bg-amber-100 text-amber-800 border-amber-200',
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  suspended: 'bg-orange-100 text-orange-800 border-orange-200',
  expired: 'bg-amber-100 text-amber-900 border-amber-300',
  revoked: 'bg-rose-100 text-rose-800 border-rose-200',
  replaced: 'bg-purple-100 text-purple-800 border-purple-200',
};

export default function CardPreviewModal({
  card,
  onClose,
  onUpdated,
  canApproveRevoke = true,
  sourcePlatform = 'website_admin',
}) {
  const [downloading, setDownloading] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [history, setHistory] = useState({ verification_logs: [], audit_logs: [] });
  const [showRealPng, setShowRealPng] = useState(true);
  const [pngUrl, setPngUrl] = useState('');

  useEffect(() => {
    if (!card?.id) return;
    let active = true;
    let objectUrl = '';

    api.get(`/v1/id-cards/${card.id}`)
      .then((res) => {
        if (active) {
          setHistory({
            verification_logs: res.data.verification_logs || [],
            audit_logs: res.data.audit_logs || [],
          });
        }
      })
      .catch(() => {});

    api.get(`/v1/id-cards/${card.id}/png?side=both`, { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(res.data);
        setPngUrl(objectUrl);
      })
      .catch(() => setShowRealPng(false));

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [card?.id, card?.updated_at]);

  if (!card) return null;

  const effStatus = card.computed_state?.result || card.status;

  const downloadBlob = async (url, filename, label) => {
    setDownloading(label);
    try {
      const res = await api.get(url, { responseType: 'blob' });
      const blobUrl = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
      toast.success(`Downloaded ${filename}`);
    } catch (err) {
      toast.error(err.response?.data?.message || `Failed to download ${label}`);
    } finally {
      setDownloading('');
    }
  };

  const openPrintPdf = async () => {
    setDownloading('print');
    try {
      const res = await api.get(`/v1/id-cards/${card.id}/pdf?mode=card&source_platform=${sourcePlatform}`, { responseType: 'blob' });
      const blobUrl = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      window.open(blobUrl, '_blank');
    } catch (err) {
      toast.error('Failed to open printable CR80 PDF');
    } finally {
      setDownloading('');
    }
  };

  const runStatus = async (status) => {
    const reason = status === 'revoked' || status === 'suspended'
      ? window.prompt(`Reason to mark card ${status}:`, '') ?? null
      : null;
    if ((status === 'revoked' || status === 'suspended') && reason === null) return;
    setBusyAction(status);
    try {
      await api.patch(`/v1/id-cards/${card.id}/status`, { status, reason, source_platform: sourcePlatform });
      toast.success(`Card status updated to ${status}`);
      onUpdated?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Status update failed');
    } finally {
      setBusyAction('');
    }
  };

  const runReplace = async () => {
    const reason = window.prompt('Reason for replacement (e.g., Lost card, Damaged, Promotion):', 'Damaged / Replacement requested');
    if (reason === null) return;
    setBusyAction('replace');
    try {
      const res = await api.post(`/v1/id-cards/${card.id}/replace`, { reason, source_platform: sourcePlatform });
      toast.success(`Issued replacement card ${res.data.card?.card_number}`);
      onUpdated?.(res.data.card);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Replacement failed');
    } finally {
      setBusyAction('');
    }
  };

  const runRenew = async () => {
    setBusyAction('renew');
    try {
      await api.post(`/v1/id-cards/${card.id}/renew`, { extend_months: 24, source_platform: sourcePlatform });
      toast.success('ID card renewed for +24 months');
      onUpdated?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Renewal failed');
    } finally {
      setBusyAction('');
    }
  };

  const runSendCardDual = async () => {
    setBusyAction('send');
    try {
      const res = await api.post('/v1/employees/communications/send-id-card', {
        card_id: card.id,
        attach_pdf: true,
        reason: 'Sent directly from ID Card Preview',
      });
      const del = res.data?.delivery || {};
      toast.success(`ID Card dispatched — Email: ${del.email?.sent ? 'Sent' : (del.email?.reason || 'Skipped')}, WhatsApp: ${del.whatsapp?.sent ? 'Sent' : (del.whatsapp?.reason || 'Skipped')}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to dispatch ID Card');
    } finally {
      setBusyAction('');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[93vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-6 py-4 bg-[#112239] text-white flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h3 className="text-base font-bold">{card.full_name}</h3>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-white/15 text-[#E6D5BE]">{card.card_number}</span>
              <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border uppercase ${STATUS_BADGE[effStatus] || STATUS_BADGE.draft}`}>
                {effStatus}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              {card.designation || 'Staff'} • {card.department || 'Operations'} • Emp ID: {card.employee_code}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => downloadBlob(`/v1/id-cards/${card.id}/pdf?mode=card&source_platform=${sourcePlatform}`, `${card.card_number}-CR80.pdf`, 'pdf')}
              disabled={Boolean(downloading)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#112239] text-white text-xs font-semibold hover:bg-[#1d3557]"
            >
              <Download className="w-3.5 h-3.5 text-[#E6D5BE]" /> CR80 PDF (Front+Back)
            </button>
            <button
              onClick={() => downloadBlob(`/v1/id-cards/${card.id}/pdf?mode=sheet&source_platform=${sourcePlatform}`, `${card.card_number}-PrintSheet.pdf`, 'sheet')}
              disabled={Boolean(downloading)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 border border-slate-200"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> A4 Print Sheet
            </button>
            <button
              onClick={() => downloadBlob(`/v1/id-cards/${card.id}/png?side=both`, `${card.card_number}-300dpi.png`, 'png')}
              disabled={Boolean(downloading)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold hover:bg-slate-200 border border-slate-200"
            >
              <ImageIcon className="w-3.5 h-3.5" /> PNG (300 DPI)
            </button>
            <button
              onClick={openPrintPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 text-amber-900 border border-amber-200 text-xs font-semibold hover:bg-amber-100"
            >
              <Printer className="w-3.5 h-3.5" /> Print Card
            </button>
            <button
              onClick={runSendCardDual}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" /> {busyAction === 'send' ? 'Sending…' : 'Send Email & WhatsApp'}
            </button>

            <div className="flex-1" />

            {canApproveRevoke && effStatus !== 'active' && effStatus !== 'replaced' && (
              <button
                onClick={() => runStatus('active')}
                disabled={Boolean(busyAction)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve / Activate
              </button>
            )}
            {canApproveRevoke && effStatus === 'active' && (
              <button
                onClick={() => runStatus('suspended')}
                disabled={Boolean(busyAction)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-orange-50 text-orange-800 border border-orange-200 text-xs font-semibold hover:bg-orange-100"
              >
                <ShieldAlert className="w-3.5 h-3.5" /> Suspend
              </button>
            )}
            {canApproveRevoke && effStatus !== 'revoked' && effStatus !== 'replaced' && (
              <button
                onClick={() => runStatus('revoked')}
                disabled={Boolean(busyAction)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold hover:bg-rose-100"
              >
                <Ban className="w-3.5 h-3.5" /> Revoke
              </button>
            )}
            {effStatus !== 'replaced' && effStatus !== 'revoked' && (
              <button
                onClick={runRenew}
                disabled={Boolean(busyAction)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-50 text-blue-800 border border-blue-200 text-xs font-semibold hover:bg-blue-100"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Renew +24m
              </button>
            )}
            <button
              onClick={runReplace}
              disabled={Boolean(busyAction)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-50 text-purple-800 border border-purple-200 text-xs font-semibold hover:bg-purple-100"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Issue Replacement
            </button>
          </div>

          {/* Dual-Side CR80 Render View */}
          <div className="bg-slate-100 rounded-2xl p-5 border border-slate-200 flex flex-col items-center gap-3">
            <div className="w-full flex items-center justify-between text-xs text-slate-600">
              <span className="font-semibold">
                {showRealPng && pngUrl ? 'Exact Print-Ready Render (True Scannable QR & Code-128 Barcode)' : 'Live Template Preview'}
              </span>
              {pngUrl && (
                <button
                  onClick={() => setShowRealPng((s) => !s)}
                  className="text-[#112239] underline font-semibold"
                >
                  Switch to {showRealPng ? 'Interactive Vector View' : 'Exact 300-DPI Print PNG'}
                </button>
              )}
            </div>

            {showRealPng && pngUrl ? (
              <img src={pngUrl} alt={`${card.card_number} Front & Back`} className="max-w-full rounded-xl shadow-md max-h-[420px] object-contain" />
            ) : (
              <div className="flex flex-wrap items-center justify-center gap-6 py-2">
                <Cr80CardRenderer
                  side="front"
                  orientation={card.orientation || 'portrait'}
                  design={card.design || {}}
                  card={card}
                  employee={card}
                  logoUrl={card.template_logo_url || '/logo-dark.png'}
                  signatureUrl={card.template_signature_url || card.default_signature_url}
                  frontBackgroundUrl={card.template_front_background_url}
                />
                <Cr80CardRenderer
                  side="back"
                  orientation={card.orientation || 'portrait'}
                  design={card.design || {}}
                  card={card}
                  employee={card}
                  logoUrl={card.template_logo_url || '/logo-dark.png'}
                  backBackgroundUrl={card.template_back_background_url}
                />
              </div>
            )}
          </div>

          {/* Verification Links & Codes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="font-bold text-slate-700">Encrypted Verification QR Link</div>
              <div className="flex items-center gap-2">
                <code className="flex-1 px-2.5 py-1.5 rounded bg-white border border-slate-200 text-slate-700 truncate">
                  {card.qr_url}
                </code>
                <button
                  onClick={() => { navigator.clipboard.writeText(card.qr_url); toast.success('Verification URL copied'); }}
                  className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-100"
                  title="Copy URL"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <a
                  href={`/verify/${encodeURIComponent(card.qr_token)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="p-2 rounded-lg bg-[#112239] text-white hover:bg-[#1d3557]"
                  title="Open Public Verification Page"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
              <div className="font-bold text-slate-700">Code-128 Barcode & Print Stats</div>
              <div className="flex items-center justify-between">
                <span>Barcode Value: <strong className="font-mono">{card.barcode_value}</strong></span>
                <span>Printed: <strong>{card.print_count || 0}×</strong></span>
                <span>Channel: <strong className="uppercase">{card.source_channel}</strong></span>
              </div>
            </div>
          </div>

          {/* History Tabs */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-xl p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-3">
                <History className="w-4 h-4 text-[#112239]" /> Verification Scans ({history.verification_logs.length})
              </div>
              <div className="space-y-2 max-h-44 overflow-y-auto text-xs">
                {history.verification_logs.map((vl) => (
                  <div key={vl.id} className="flex items-center justify-between py-1.5 border-b border-slate-100 last:border-0">
                    <div>
                      <span className="font-semibold uppercase">{vl.scan_method}</span>
                      <span className="text-slate-400"> via {vl.source_platform}</span>
                      <div className="text-[11px] text-slate-400">{new Date(vl.verified_at).toLocaleString('en-IN')}</div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      vl.indicator_color === 'GREEN' ? 'bg-emerald-100 text-emerald-700' :
                      vl.indicator_color === 'ORANGE' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'
                    }`}>
                      {vl.verification_result.toUpperCase()}
                    </span>
                  </div>
                ))}
                {!history.verification_logs.length && <div className="text-slate-400">No scans recorded yet.</div>}
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl p-4">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-3">
                <History className="w-4 h-4 text-[#C9A96E]" /> Audit Events ({history.audit_logs.length})
              </div>
              <div className="space-y-2 max-h-44 overflow-y-auto text-xs">
                {history.audit_logs.map((al) => (
                  <div key={al.id} className="flex items-center justify-between py-1.5 border-b border-slate-100 last:border-0">
                    <div>
                      <span className="font-semibold">{al.action}</span>
                      <div className="text-[11px] text-slate-400">{al.actor_name} · {al.source_platform}</div>
                    </div>
                    <span className="text-[11px] text-slate-400">{new Date(al.created_at).toLocaleDateString('en-GB')}</span>
                  </div>
                ))}
                {!history.audit_logs.length && <div className="text-slate-400">No audit history yet.</div>}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
