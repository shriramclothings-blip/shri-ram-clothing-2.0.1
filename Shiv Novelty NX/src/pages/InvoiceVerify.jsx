import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, XCircle, AlertTriangle, ShieldCheck, FileText, ArrowLeft } from 'lucide-react';
import { OrderDocsService } from '../services/orderDocsService';

export default function InvoiceVerify() {
  const { token } = useParams();
  const [state, setState] = useState({ loading: true, data: null, error: null });

  useEffect(() => {
    document.title = 'Document Verification | SHIV NOVELTY NX';
    let active = true;
    OrderDocsService.verifyPublic(token)
      .then((data) => { if (active) setState({ loading: false, data, error: null }); })
      .catch((err) => {
        if (active) setState({
          loading: false,
          data: null,
          error: err.response?.data?.message || 'Document could not be verified.',
        });
      });
    return () => { active = false; };
  }, [token]);

  const d = state.data;
  const accent = d?.accent_color || '#111111';
  const fmtMoney = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

  return (
    <main className="min-h-[70vh] bg-[#F5F7FA] py-12 px-4 flex items-center justify-center">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E2E8F0] shadow-lg overflow-hidden">
        {/* Brand Header */}
        <div className="px-6 py-5 text-white flex items-center justify-between gap-3" style={{ backgroundColor: accent }}>
          <div className="flex items-center gap-3">
            <img src="/logo-light.png" alt="Shiv Novelty NX" className="h-10 w-auto object-contain" />
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest opacity-80">Official Verification</p>
              <h1 className="text-base font-extrabold tracking-tight">{d?.business_name || 'SHIV NOVELTY NX'}</h1>
            </div>
          </div>
          <ShieldCheck className="w-8 h-8 opacity-90 shrink-0" />
        </div>

        <div className="p-6">
          {state.loading && (
            <div className="py-10 flex flex-col items-center gap-3">
              <div className="snnx-spinner" />
              <p className="text-xs font-semibold text-[#64748B]">Verifying document authenticity...</p>
            </div>
          )}

          {!state.loading && state.error && (
            <div className="text-center py-6 space-y-3">
              <XCircle className="w-14 h-14 text-rose-500 mx-auto" />
              <h2 className="text-lg font-extrabold text-[#0F172A]">Verification Failed</h2>
              <p className="text-xs text-[#64748B]">{state.error}</p>
            </div>
          )}

          {!state.loading && d && (
            <div className="space-y-5">
              <div className={`p-4 rounded-xl border flex items-center gap-3 ${
                d.status === 'valid'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : d.status === 'superseded'
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}>
                {d.status === 'valid' ? (
                  <CheckCircle2 className="w-7 h-7 shrink-0 text-emerald-600" />
                ) : d.status === 'superseded' ? (
                  <AlertTriangle className="w-7 h-7 shrink-0 text-amber-600" />
                ) : (
                  <XCircle className="w-7 h-7 shrink-0 text-rose-600" />
                )}
                <div>
                  <p className="text-sm font-extrabold uppercase tracking-wide">
                    {d.status === 'valid' ? 'Authentic & Valid' : d.status === 'superseded' ? 'Superseded Version' : 'Cancelled Document'}
                  </p>
                  <p className="text-[11px] opacity-85">
                    {d.status === 'valid'
                      ? 'This document was officially issued by the merchant.'
                      : d.status === 'superseded'
                        ? 'A newer revised version has replaced this document.'
                        : d.cancelled_reason || 'This document has been cancelled.'}
                  </p>
                </div>
              </div>

              <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-xl text-xs">
                {[
                  ['Business', d.business_name],
                  ['Document Type', d.doc_label || d.doc_type],
                  ['Document No.', d.doc_number],
                  ['Version', `v${d.version || 1}`],
                  ['Order Reference', `#${d.order_ref}`],
                  ['Issued Date', fmtDate(d.issued_at)],
                  ['Document Amount', fmtMoney(d.grand_total)],
                ].map(([label, val]) => (
                  <div key={label} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <span className="text-[#64748B] font-medium">{label}</span>
                    <span className="font-bold text-[#0F172A] text-right">{val}</span>
                  </div>
                ))}
              </div>

              <p className="text-[10px] text-[#64748B] flex items-start gap-1.5 leading-relaxed">
                <FileText className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#0F2142]" />
                For customer privacy protection, personal contact details, shipping address, and itemized records are not displayed on public verification links.
              </p>
            </div>
          )}

          <div className="mt-6 pt-4 border-t border-[#E2E8F0] text-center">
            <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F2142] hover:underline">
              <ArrowLeft className="w-3.5 h-3.5" /> Return to Storefront
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
