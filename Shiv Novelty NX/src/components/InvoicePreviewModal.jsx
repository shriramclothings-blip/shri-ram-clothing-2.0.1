import { useEffect, useState } from 'react';
import {
  Printer, Download, Mail, X, ShieldCheck, Truck, Headphones, Heart,
  Phone, Globe, ExternalLink, MapPin, User as UserIcon, ShoppingBag,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { OrderDocsService } from '../services/orderDocsService';
const resolveImageUrl = (raw) => {
  if (!raw) return '';
  const s = String(raw).trim();
  return /^https?:\/\//i.test(s) || s.startsWith('/') ? s : `/${s}`;
};

const money = (v) => Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

const DOC_TITLES = {
  tax_invoice: 'TAX INVOICE',
  retail_invoice: 'INVOICE',
  packing_slip: 'PACKING SLIP',
  shipping_label: 'SHIPPING LABEL',
  credit_note: 'CREDIT NOTE',
  debit_note: 'DEBIT NOTE',
  payment_receipt: 'PAYMENT RECEIPT',
};

export default function InvoicePreviewModal({ doc, onClose, onEmailSent }) {
  const [barcodeSrc, setBarcodeSrc] = useState(null);
  const [qrSrc, setQrSrc] = useState(null);
  const [emailing, setEmailing] = useState(false);

  const snap = doc?.snapshot_json || {};
  const biz = snap.business || {};
  const cust = snap.customer || {};
  const ord = snap.order || {};
  const totals = snap.totals || {};
  const items = Array.isArray(snap.items) ? snap.items : [];
  const gstBreakup = Array.isArray(snap.gst_breakup) ? snap.gst_breakup : [];
  const accent = biz.accent_color || '#0F2142';
  const docType = doc?.doc_type || 'retail_invoice';
  const isPacking = docType === 'packing_slip';
  const isLabel = docType === 'shipping_label';
  const showGst = Boolean(snap.gst_enabled) && !isPacking && !isLabel;

  useEffect(() => {
    if (!doc?.id) return;
    let bUrl = null;
    let qUrl = null;
    let active = true;

    OrderDocsService.fetchBarcodeUrl(doc.id)
      .then((u) => { if (active) { bUrl = u; setBarcodeSrc(u); } else URL.revokeObjectURL(u); })
      .catch(() => {});
    OrderDocsService.fetchQrUrl(doc.id)
      .then((u) => { if (active) { qUrl = u; setQrSrc(u); } else URL.revokeObjectURL(u); })
      .catch(() => {});

    return () => {
      active = false;
      if (bUrl) URL.revokeObjectURL(bUrl);
      if (qUrl) URL.revokeObjectURL(qUrl);
    };
  }, [doc?.id]);

  if (!doc) return null;

  const handleDownloadPdf = async (size = 'a4') => {
    try {
      const fname = `${String(doc.doc_number || 'document').replace(/[^A-Za-z0-9_-]/g, '_')}${size === 'thermal' ? '_4x6' : ''}.pdf`;
      await OrderDocsService.downloadPdf(doc.id, fname, size);
      toast.success('PDF downloaded');
    } catch {
      toast.error('PDF download failed');
    }
  };

  const handleEmail = async () => {
    if (!ord.id) return;
    setEmailing(true);
    try {
      const res = await OrderDocsService.notifyInvoice(ord.id);
      if (res.sent) toast.success(res.message);
      else toast(res.message, { icon: 'ℹ️' });
      onEmailSent?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to email invoice');
    } finally {
      setEmailing(false);
    }
  };

  const statusColors = {
    paid: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    pending: 'bg-amber-100 text-amber-800 border-amber-200',
    refunded: 'bg-purple-100 text-purple-800 border-purple-200',
    failed: 'bg-rose-100 text-rose-800 border-rose-200',
  };
  const payStatus = String(ord.payment_status || 'pending').toLowerCase();

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/70 backdrop-blur-sm overflow-y-auto p-2 sm:p-6 print:static print:bg-white print:p-0">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #snnx-invoice-sheet, #snnx-invoice-sheet * { visibility: visible !important; }
          #snnx-invoice-sheet {
            position: fixed !important; left: 0; top: 0; width: 100% !important;
            max-width: 100% !important; margin: 0 !important; box-shadow: none !important;
            border: none !important; border-radius: 0 !important;
          }
        }
      `}</style>

      {/* Floating Action Toolbar */}
      <div className="max-w-[820px] mx-auto mb-3 bg-white/95 rounded-2xl border border-slate-200 shadow-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider text-white" style={{ backgroundColor: accent }}>
            {DOC_TITLES[docType] || docType}
          </span>
          <span className="text-xs font-bold text-slate-800 truncate">{doc.doc_number}</span>
          {doc.status !== 'valid' && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-rose-100 text-rose-700">{doc.status}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer">
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
          <button onClick={() => handleDownloadPdf('a4')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-xs font-bold cursor-pointer" style={{ backgroundColor: accent }}>
            <Download className="w-3.5 h-3.5" /> PDF (A4)
          </button>
          {isLabel && (
            <button onClick={() => handleDownloadPdf('thermal')} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-bold cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Thermal 4×6
            </button>
          )}
          {!isPacking && !isLabel && (
            <button onClick={handleEmail} disabled={emailing} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
              <Mail className="w-3.5 h-3.5" /> {emailing ? 'Sending...' : 'Email'}
            </button>
          )}
          {doc.verification_token && (
            <a
              href={`/verify-invoice/${doc.verification_token}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold"
              title="Open Public QR Verification Page"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Verify
            </a>
          )}
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* A4 Sheet — Matches Uploaded #0F2142 Navy Mockup */}
      <article
        id="snnx-invoice-sheet"
        className="max-w-[820px] mx-auto bg-white shadow-2xl rounded-xl overflow-hidden border border-slate-200 text-slate-900 relative"
      >
        {doc.status !== 'valid' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-20">
            <span className="text-6xl font-black uppercase tracking-widest text-rose-500/20 -rotate-24 border-4 border-rose-500/20 px-8 py-2 rounded-xl">
              {doc.status}
            </span>
          </div>
        )}

        {/* 1. Clean Geometric Navy Header Band (zero overlap at all widths!) */}
        <div className="relative bg-white overflow-hidden">
          <div
            className="hidden sm:block absolute top-0 right-0 bottom-0 w-[34%]"
            style={{ backgroundColor: accent, clipPath: 'polygon(14% 0, 100% 0, 100% 100%, 0% 100%)' }}
          />
          <div className="relative px-5 sm:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {/* Brand Emblem + Wordmark */}
            <div className="flex items-center gap-3.5 sm:max-w-[60%] min-w-0">
              <div className="w-12 h-12 rounded-xl flex items-center justify-center text-white shrink-0 shadow-sm relative" style={{ backgroundColor: accent }}>
                <ShoppingBag className="w-7 h-7 stroke-[2.1]" />
                <span className="absolute text-[10px] font-black top-[54%] left-1/2 -translate-x-1/2 -translate-y-1/2">
                  {(biz.name || 'S').charAt(0)}
                </span>
              </div>
              <div className="border-l border-slate-300 pl-3.5 min-w-0">
                <h2 className="text-lg sm:text-xl font-black tracking-tight leading-tight break-words" style={{ color: accent }}>
                  {(biz.name || 'SHIV NOVELTY NX').toUpperCase()}
                </h2>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500 mt-1">
                  {biz.tagline || 'SHOP SMART. LIVE BETTER.'}
                </p>
                {showGst && biz.gstin && (
                  <p className="text-[10px] font-bold text-slate-600 mt-0.5">GSTIN: {biz.gstin}</p>
                )}
              </div>
            </div>

            {/* Document Title + Sequential No */}
            <div className="sm:text-right text-white sm:max-w-[34%] shrink-0">
              <div className="rounded-xl px-4 py-2 sm:p-0 max-sm:bg-[var(--snx-accent)] sm:bg-transparent" style={{ '--snx-accent': accent }}>
                <p className="text-xl sm:text-2xl font-black tracking-wider leading-none whitespace-nowrap">
                  {DOC_TITLES[docType] || 'INVOICE'}
                </p>
                <p className="text-xs font-bold text-slate-200 mt-1.5 tracking-wide break-all">
                  #{doc.doc_number}
                </p>
                {doc.version > 1 && <p className="text-[10px] text-amber-300 font-bold">Revised v{doc.version}</p>}
              </div>
            </div>
          </div>
        </div>

        {/* 2. Contact Strip */}
        <div className="bg-[#F1F4F8] border-y border-slate-200 px-6 py-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[11px] font-semibold text-slate-700">
          {biz.phone && <span className="inline-flex items-center gap-1.5"><Phone className="w-3.5 h-3.5" style={{ color: accent }} /> {biz.phone}</span>}
          {biz.email && <span className="inline-flex items-center gap-1.5"><Mail className="w-3.5 h-3.5" style={{ color: accent }} /> {biz.email}</span>}
          {biz.website && <span className="inline-flex items-center gap-1.5"><Globe className="w-3.5 h-3.5" style={{ color: accent }} /> {biz.website}</span>}
        </div>

        <div className="p-6 sm:p-8 space-y-6">
          {/* 3. Bill To | Ship To | Order Meta */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 text-xs">
            <div className="space-y-1 sm:border-r sm:border-slate-200 sm:pr-4">
              <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider" style={{ color: accent }}>
                <UserIcon className="w-3.5 h-3.5" /> Bill To
              </p>
              <p className="font-extrabold text-sm text-slate-900 pt-0.5">{cust.name || 'Customer'}</p>
              <p className="text-slate-600 leading-relaxed">
                {cust.address}<br />
                {[cust.city, cust.state].filter(Boolean).join(', ')} {cust.pincode ? `- ${cust.pincode}` : ''}
              </p>
              {cust.phone && <p className="font-semibold text-slate-700 inline-flex items-center gap-1 pt-0.5"><Phone className="w-3 h-3" /> {cust.phone}</p>}
            </div>

            <div className="space-y-1 sm:border-r sm:border-slate-200 sm:pr-4">
              <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider" style={{ color: accent }}>
                <Truck className="w-3.5 h-3.5" /> Ship To
              </p>
              <p className="font-extrabold text-sm text-slate-900 pt-0.5">{cust.name || 'Customer'}</p>
              <p className="text-slate-600 leading-relaxed">
                {cust.address}<br />
                {[cust.city, cust.state].filter(Boolean).join(', ')} {cust.pincode ? `- ${cust.pincode}` : ''}
              </p>
              {cust.phone && <p className="font-semibold text-slate-700 inline-flex items-center gap-1 pt-0.5"><MapPin className="w-3 h-3" /> {cust.phone}</p>}
            </div>

            <div className="space-y-1.5">
              {[
                ['Order ID', `#${ord.order_id || ''}`],
                ['Doc Date', fmtDate(doc.generated_at)],
                ['Order Date', fmtDate(ord.created_at)],
                ...(isPacking || isLabel
                  ? [
                      ['Courier', ord.courier_name || 'Standard'],
                      ['Tracking', ord.tracking_number || 'Pending'],
                    ]
                  : [['Payment Method', String(ord.payment_method || 'COD').toUpperCase()]]),
              ].map(([k, v]) => (
                <div key={k} className="grid grid-cols-[100px_1fr] gap-1 items-center">
                  <span className="font-semibold text-slate-500">{k}</span>
                  <span className="font-bold text-slate-900">: {v}</span>
                </div>
              ))}
              {!isPacking && (
                <div className="grid grid-cols-[100px_1fr] gap-1 items-center pt-0.5">
                  <span className="font-semibold text-slate-500">Status</span>
                  <span>
                    : <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${statusColors[payStatus] || statusColors.pending}`}>{payStatus}</span>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* 4. Line Items Table */}
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="text-white" style={{ backgroundColor: accent }}>
                  <th className="py-2.5 px-2.5 text-center w-8">#</th>
                  <th className="py-2.5 px-3 text-left">Product Details</th>
                  <th className="py-2.5 px-2.5 text-center">{showGst ? 'HSN/SAC' : 'SKU / HSN'}</th>
                  <th className="py-2.5 px-2 text-center w-10">Qty</th>
                  {!isPacking && !isLabel && (
                    <>
                      <th className="py-2.5 px-2.5 text-right">Unit Price (₹)</th>
                      {showGst && (
                        <>
                          <th className="py-2.5 px-2 text-right">Disc. (₹)</th>
                          <th className="py-2.5 px-2.5 text-right">Taxable (₹)</th>
                          <th className="py-2.5 px-2 text-right">GST (%)</th>
                          <th className="py-2.5 px-2 text-right">GST (₹)</th>
                        </>
                      )}
                      <th className="py-2.5 px-3 text-right">Total (₹)</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((it, i) => (
                  <tr key={i} className={i % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                    <td className="py-2.5 px-2.5 text-center font-semibold text-slate-600">{i + 1}</td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {it.image_url ? (
                          <img src={resolveImageUrl(it.image_url)} alt={it.title} className="w-10 h-10 rounded-md object-cover border border-slate-200 shrink-0 bg-slate-100" />
                        ) : (
                          <div className="w-10 h-10 rounded-md border border-slate-200 shrink-0 bg-slate-100 flex items-center justify-center text-xs font-black" style={{ color: accent }}>
                            {String(it.title || 'P').charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 leading-tight break-words">{it.title}</p>
                          <p className="text-[10px] text-slate-500 mt-0.5">{it.variant || 'Standard'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 text-center text-slate-600 font-medium">
                      {showGst ? (it.hsn_code || '—') : (it.sku !== '—' ? it.sku : (it.hsn_code || '—'))}
                    </td>
                    <td className="py-2.5 px-2 text-center font-bold">{it.qty}</td>
                    {!isPacking && !isLabel && (
                      <>
                        <td className="py-2.5 px-2.5 text-right text-slate-700">{money(it.unit_price)}</td>
                        {showGst && (
                          <>
                            <td className="py-2.5 px-2 text-right text-slate-600">{money(it.discount)}</td>
                            <td className="py-2.5 px-2.5 text-right text-slate-700">{money(it.taxable_value)}</td>
                            <td className="py-2.5 px-2 text-right text-slate-600">{it.gst_rate}%</td>
                            <td className="py-2.5 px-2 text-right text-slate-700">{money(it.tax_amount)}</td>
                          </>
                        )}
                        <td className="py-2.5 px-3 text-right font-extrabold text-slate-900">{money(it.total)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 5. Payment Summary + Optional GST Breakup */}
          {!isPacking && !isLabel && (
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
              <div className={showGst && gstBreakup.length > 0 ? 'sm:col-span-5' : 'sm:col-span-6'}>
                <div className="rounded-lg overflow-hidden border border-slate-200">
                  <div className="px-3.5 py-2 text-xs font-extrabold text-white" style={{ backgroundColor: accent }}>
                    Payment Summary
                  </div>
                  <div className="divide-y divide-slate-200 text-xs bg-slate-50/60">
                    <div className="px-3.5 py-1.5 flex justify-between"><span className="text-slate-600">Subtotal (Before Discount)</span><span className="font-bold">₹{money(totals.subtotal)}</span></div>
                    <div className="px-3.5 py-1.5 flex justify-between"><span className="text-slate-600">Total Discount</span><span className="font-bold text-emerald-700">₹{money(totals.discount)}</span></div>
                    <div className="px-3.5 py-1.5 flex justify-between"><span className="text-slate-600">Shipping Charges</span><span className="font-bold">{totals.shipping > 0 ? `₹${money(totals.shipping)}` : 'FREE'}</span></div>
                    {showGst && (
                      <>
                        <div className="px-3.5 py-1.5 flex justify-between"><span className="text-slate-600">Taxable Amount</span><span className="font-bold">₹{money(totals.taxable)}</span></div>
                        <div className="px-3.5 py-1.5 flex justify-between"><span className="text-slate-600">Total GST</span><span className="font-bold">₹{money(totals.total_tax)}</span></div>
                      </>
                    )}
                    <div className="px-3.5 py-2.5 flex justify-between items-center text-white font-black text-sm" style={{ backgroundColor: accent }}>
                      <span>Grand Total</span>
                      <span>₹ {money(totals.grand_total)}</span>
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 text-[11px]">
                  <p className="font-extrabold text-slate-900">Amount in Words:</p>
                  <p className="text-slate-600 font-medium">{totals.amount_in_words}</p>
                </div>
              </div>

              {showGst && gstBreakup.length > 0 && (
                <div className="sm:col-span-7">
                  <div className="rounded-lg overflow-hidden border border-slate-200">
                    <div className="px-3.5 py-2 text-xs font-extrabold bg-[#E8ECF3]" style={{ color: accent }}>
                      GST Breakup
                    </div>
                    <table className="w-full text-[11px]">
                      <thead className="text-white" style={{ backgroundColor: accent }}>
                        <tr>
                          <th className="py-1.5 px-2.5 text-left">GST Rate</th>
                          <th className="py-1.5 px-2.5 text-right">Taxable (₹)</th>
                          <th className="py-1.5 px-2.5 text-right">{snap.is_intra_state ? 'CGST (₹)' : 'IGST (₹)'}</th>
                          <th className="py-1.5 px-2.5 text-right">{snap.is_intra_state ? 'SGST (₹)' : '—'}</th>
                          <th className="py-1.5 px-2.5 text-right">Total Tax (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {gstBreakup.map((r) => (
                          <tr key={r.rate} className="bg-slate-50/50">
                            <td className="py-1.5 px-2.5 font-bold">{r.rate}%</td>
                            <td className="py-1.5 px-2.5 text-right">{money(r.taxable)}</td>
                            <td className="py-1.5 px-2.5 text-right">{money(snap.is_intra_state ? r.cgst : r.igst)}</td>
                            <td className="py-1.5 px-2.5 text-right">{snap.is_intra_state ? money(r.sgst) : '0.00'}</td>
                            <td className="py-1.5 px-2.5 text-right font-bold">{money(r.total_tax)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {(!showGst || !gstBreakup.length) && snap.reason && (
                <div className="sm:col-span-6 p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs">
                  <p className="font-extrabold text-amber-900">Adjustment Reason</p>
                  <p className="text-amber-800 mt-1">{snap.reason}</p>
                </div>
              )}
            </div>
          )}

          {/* 6. Barcode + QR + Terms & Conditions + Authorised Signatory */}
          <div className="pt-4 border-t border-slate-300 grid grid-cols-2 sm:grid-cols-[160px_84px_1fr_135px] gap-4 items-center">
            <div className="flex flex-col items-center justify-center sm:border-r sm:border-slate-200 sm:pr-3">
              {barcodeSrc ? (
                <img src={barcodeSrc} alt="Document Barcode" className="max-h-16 object-contain" />
              ) : (
                <div className="h-14 w-36 bg-slate-100 rounded flex items-center justify-center text-[10px] font-bold text-slate-400">
                  {doc.barcode_value}
                </div>
              )}
            </div>
            <div className="flex flex-col items-center justify-center">
              {qrSrc ? (
                <img src={qrSrc} alt="Verification QR" className="w-[74px] h-[74px] border border-slate-200 rounded p-0.5 bg-white" />
              ) : (
                <div className="w-[74px] h-[74px] bg-slate-100 rounded flex items-center justify-center text-[10px] text-slate-400">QR</div>
              )}
            </div>
            <div className="col-span-2 sm:col-span-1 text-[10px] leading-relaxed text-slate-600 sm:border-x sm:border-slate-200 sm:px-3">
              <p className="font-extrabold text-[11px] mb-1" style={{ color: accent }}>Terms &amp; Conditions:</p>
              <ol className="list-decimal list-inside space-y-0.5">
                {(biz.terms || [
                  'Goods once sold are subject to our 7-day return policy.',
                  'Returns are applicable only for eligible defective/unused items.',
                  'For any support, contact us within 7 days of delivery.',
                  'Thank you for shopping with us!',
                ]).slice(0, 4).map((t, i) => <li key={i}>{t}</li>)}
              </ol>
            </div>
            <div className="col-span-2 sm:col-span-1 text-center pt-4 sm:pt-0">
              <div className="border-t border-slate-800 pt-1.5 mt-6">
                <p className="text-[11px] font-extrabold text-slate-900">Authorised Signatory</p>
                <p className="text-[10px] text-slate-500">{biz.signatory_label || `For ${biz.name}`}</p>
              </div>
            </div>
          </div>
        </div>

        {/* 7. Dark Navy Footer Trust Strip */}
        <div className="text-white px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-[11px]" style={{ backgroundColor: accent }}>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 font-semibold opacity-95">
            <span className="inline-flex items-center gap-1.5"><ShieldCheck className="w-4 h-4" /> 100% Secure Payments</span>
            <span className="inline-flex items-center gap-1.5"><Truck className="w-4 h-4" /> Fast &amp; Reliable Delivery</span>
            <span className="inline-flex items-center gap-1.5"><Headphones className="w-4 h-4" /> Dedicated Support</span>
          </div>
          <div className="inline-flex items-center gap-1.5 font-bold italic">
            <span>{biz.footer_note || 'Thank You for Shopping with us!'}</span>
            <Heart className="w-4 h-4" />
          </div>
        </div>
      </article>
    </div>
  );
}
