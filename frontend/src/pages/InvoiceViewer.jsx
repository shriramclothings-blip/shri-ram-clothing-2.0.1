/**
 * Shri Ram Clothings Invoice Viewer — Commercial Desktop & Print Page
 * Unified brand styling matching the official commercial PDF invoice.
 */

import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../utils/api';
import BrandLogo from '../components/BrandLogo';

// ── Inline SVG Icons ────────────────────────────────────────────────────────
const IconDownload = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
);

const IconPrinter = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="6 9 6 2 18 2 18 9" />
    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    <rect x="6" y="14" width="12" height="8" />
  </svg>
);

const IconShare = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="18" cy="5" r="3" />
    <circle cx="6" cy="12" r="3" />
    <circle cx="18" cy="19" r="3" />
    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
  </svg>
);

const IconCheck = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const IconClock = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <polyline points="12 6 12 12 16 14" />
  </svg>
);

const IconWarning = () => (
  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" />
    <line x1="12" y1="8" x2="12" y2="12" />
    <line x1="12" y1="16" x2="12.01" y2="16" />
  </svg>
);

const IconPin = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />
  </svg>
);

const Rs = (n) =>
  'Rs. ' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';

const Spinner = () => (
  <div
    style={{
      width: 36,
      height: 36,
      border: '3px solid #e6e0d8',
      borderTopColor: '#1e1b18',
      borderRadius: '50%',
      animation: 'spin 0.8s linear infinite',
    }}
  />
);

export default function InvoiceViewer() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (token) fetchInvoice();
  }, [token]);

  const fetchInvoice = async () => {
    try {
      setLoading(true);
      const r = await api.get(`/invoices/public/${token}`);
      setInvoice(r.data.invoice);
    } catch (err) {
      setError(err.response?.data?.message || 'Invoice not found');
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = async () => {
    try {
      setDownloading(true);
      const r = await api.get(`/invoices/public/${token}/download`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([r.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `Invoice_${invoice.invoice_number}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      alert('Download failed. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      navigator.share({ title: `Invoice ${invoice.invoice_number}`, url: window.location.href }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f5f0e8' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
          <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
          <Spinner />
          <p style={{ fontSize: 13, color: '#6d665c', letterSpacing: '0.08em' }}>LOADING INVOICE</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f5f0e8', padding: 24 }}>
        <div style={{ maxWidth: 400, textAlign: 'center', background: '#fff', padding: 36, borderRadius: 12, border: '1px solid #e6e0d8' }}>
          <div style={{ width: 68, height: 68, border: '1.5px solid #e6e0d8', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px', color: '#8c6d46' }}>
            <IconWarning />
          </div>
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#1e1b18', marginBottom: 8 }}>Invoice Not Found</h2>
          <p style={{ fontSize: 14, color: '#5a5750', marginBottom: 24, lineHeight: 1.6 }}>{error}</p>
          <button
            onClick={() => navigate('/')}
            style={{ padding: '11px 26px', background: '#1e1b18', color: '#faf7f2', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}
          >
            Back to Storefront
          </button>
        </div>
      </div>
    );
  }

  if (!invoice) return null;

  const isPaid = invoice.payment_status === 'paid';
  const isCOD = (invoice.payment_method || '').toLowerCase() === 'cod';
  const payMethod = isCOD ? 'Cash On Delivery' : (invoice.payment_method || 'Online').toUpperCase();
  const statusLabel = isPaid ? 'Paid' : isCOD ? 'Cash On Delivery' : 'Pending';
  const subtotal = Number(invoice.subtotal || 0);
  const discount = Number(invoice.discount || invoice.discount_amount || 0);
  const taxAmt = Number(invoice.tax_amount || 0);
  const shipping = Number(invoice.delivery_charge || 0);
  const total = Number(invoice.total || 0);

  const addr = [
    invoice.address?.line1 || (typeof invoice.address === 'string' ? invoice.address : ''),
    invoice.address?.landmark,
    invoice.address?.city || invoice.city,
    invoice.address?.state
      ? `${invoice.address.state} - ${invoice.address.pincode || ''}`
      : invoice.state
      ? `${invoice.state} - ${invoice.pincode || ''}`
      : invoice.pincode,
  ]
    .filter(Boolean)
    .join(', ');

  const qrImageUrl = `https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=6&data=${encodeURIComponent(window.location.href)}`;

  return (
    <div style={{ minHeight: '100vh', background: '#f5f0e8', fontFamily: "'Inter', 'Segoe UI', system-ui, sans-serif", color: '#1e1b18' }}>
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes fadeUp { from { opacity:0; transform:translateY(12px); } to { opacity:1; transform:translateY(0); } }
        .inv-btn-primary:hover:not(:disabled) { opacity: 0.92; }
        .inv-btn-secondary:hover { background: rgba(255,255,255,0.12) !important; }
        .inv-desktop-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
        @media (max-width: 840px) {
          .inv-desktop-grid { grid-template-columns: 1fr; }
          .inv-desktop-cell { border-right: none !important; }
        }
        @media print {
          .no-print { display: none !important; }
          body { background: #fff !important; }
        }
      `}</style>

      {/* Top Action Header */}
      <div className="no-print" style={{ background: '#1e1b18', borderBottom: '2px solid #c9a96e' }}>
        <div style={{ maxWidth: 980, margin: '0 auto', padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <BrandLogo variant="light" size="sm" />
            <span style={{ width: 1, height: 22, background: '#3f3a34' }} />
            <span style={{ fontSize: 11, color: '#c9a96e', letterSpacing: '0.16em', fontWeight: 700, textTransform: 'uppercase' }}>
              Commercial Invoice
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              onClick={handleDownload}
              disabled={downloading}
              className="inv-btn-primary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '9px 18px',
                background: '#c9a96e',
                color: '#1e1b18',
                border: 'none',
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 700,
                cursor: downloading ? 'not-allowed' : 'pointer',
                opacity: downloading ? 0.6 : 1,
              }}
            >
              <IconDownload />
              {downloading ? 'Preparing PDF...' : 'Download PDF'}
            </button>
            <button
              onClick={() => window.print()}
              className="inv-btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '9px 14px',
                background: 'transparent',
                color: '#faf7f2',
                border: '1px solid rgba(250,247,242,0.25)',
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <IconPrinter />
              Print
            </button>
            <button
              onClick={handleShare}
              className="inv-btn-secondary"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '9px 14px',
                background: 'transparent',
                color: '#faf7f2',
                border: '1px solid rgba(250,247,242,0.25)',
                borderRadius: 6,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {copied ? <><IconCheck /> Copied</> : <><IconShare /> Share</>}
            </button>
          </div>
        </div>
      </div>

      {/* Main Desktop Invoice Sheet */}
      <div style={{ maxWidth: 980, margin: '0 auto', padding: '28px 24px 56px', animation: 'fadeUp 0.3s ease' }}>
        <div style={{ background: '#ffffff', borderRadius: 10, border: '1px solid #e6e0d8', overflow: 'hidden', boxShadow: '0 8px 30px rgba(30,27,24,0.06)' }}>

          {/* Card Brand Banner */}
          <div style={{ background: '#1e1b18', padding: '28px 32px', borderBottom: '3px solid #c9a96e', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 24 }}>
            <div style={{ minWidth: 260, flex: '1 1 320px' }}>
              <BrandLogo variant="light" size="md" />
              <div style={{ marginTop: 14, fontSize: 12, color: '#d6d0c8', lineHeight: 1.7 }}>
                <strong style={{ color: '#faf7f2' }}>Tech &amp; Operations:</strong> Dinesh Global Enterprise Private Limited<br />
                Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001<br />
                support@shriramclothings.in &nbsp;|&nbsp; +91 79846 26447 &nbsp;|&nbsp; www.shriramclothings.in
              </div>
            </div>

            <div style={{ textAlign: 'right', flex: '0 1 auto', minWidth: 220 }}>
              <div style={{ fontSize: 10, color: '#c9a96e', letterSpacing: '0.18em', fontWeight: 700, textTransform: 'uppercase' }}>
                Commercial Invoice
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: '#faf7f2', fontFamily: 'monospace', marginTop: 4, letterSpacing: '0.03em' }}>
                #{invoice.invoice_number}
              </div>
              <div style={{ marginTop: 10, fontSize: 12, color: '#b8a898' }}>
                Order ID: <strong style={{ color: '#faf7f2', fontFamily: 'monospace' }}>#{invoice.order_id}</strong>
              </div>
              <div style={{ marginTop: 4, fontSize: 12, color: '#b8a898' }}>
                Date: <strong style={{ color: '#faf7f2' }}>{fmtDate(invoice.date || invoice.created_at)}</strong>
              </div>
            </div>
          </div>

          {/* Payment Status Ribbon */}
          <div style={{ padding: '14px 32px', background: '#faf9f6', borderBottom: '1px solid #e6e0d8', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '5px 14px',
                borderRadius: 4,
                background: isPaid ? '#e8f5e9' : '#fff3e0',
                color: isPaid ? '#2e7d32' : '#92400e',
                border: `1px solid ${isPaid ? '#c8e6c9' : '#ffe0b2'}`,
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {isPaid ? <IconCheck /> : <IconClock />}
              Payment Status: {statusLabel}
            </span>
            <div style={{ fontSize: 12, color: '#5a5750' }}>
              Payment Method: <strong style={{ color: '#1e1b18' }}>{payMethod}</strong>
              {invoice.paytm_txn_id ? (
                <span style={{ marginLeft: 14 }}>
                  Txn ID: <strong style={{ fontFamily: 'monospace', color: '#1e1b18' }}>{invoice.paytm_txn_id}</strong>
                </span>
              ) : null}
            </div>
          </div>

          {/* 3-Column Desktop Grid: Bill To | Ship To / Billing Counter | Order Summary */}
          <div className="inv-desktop-grid" style={{ borderBottom: '1px solid #e6e0d8' }}>
            <div className="inv-desktop-cell" style={{ padding: '22px 28px', borderRight: '1px solid #e6e0d8' }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#8c6d46', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 10 }}>
                {invoice.sales_channel === 'POS' ? 'Bill To (Customer)' : 'Bill To'}
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: '#1e1b18', marginBottom: 6 }}>{invoice.customer_name || 'Customer'}</div>
              {(invoice.sales_channel !== 'POS' ? addr : (addr && invoice.billing_counter_address && !invoice.billing_counter_address.toLowerCase().includes(String(invoice.address?.line1 || '').trim().toLowerCase()) && !/in-store purchase/i.test(addr) ? addr : '')) && (
                <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 13, color: '#5a5750', lineHeight: 1.55, marginBottom: 6 }}>
                  <span style={{ color: '#8c6d46', marginTop: 2, flexShrink: 0 }}><IconPin /></span>
                  <span>{addr}</span>
                </div>
              )}
              {invoice.customer_phone && (
                <div style={{ fontSize: 13, color: '#5a5750' }}>Phone: {invoice.customer_phone}</div>
              )}
              {invoice.customer_email && (
                <div style={{ fontSize: 13, color: '#5a5750', wordBreak: 'break-all' }}>Email: {invoice.customer_email}</div>
              )}
            </div>

            <div className="inv-desktop-cell" style={{ padding: '22px 28px', borderRight: '1px solid #e6e0d8' }}>
              {invoice.sales_channel === 'POS' ? (
                <>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#8c6d46', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 10 }}>
                    Billing Counter &amp; Store
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#1e1b18', marginBottom: 4 }}>{invoice.store_name || 'Shri Ram Clothings'}</div>
                  {invoice.counter_name && (
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: '#8c6d46', marginBottom: 6 }}>Counter: {invoice.counter_name}</div>
                  )}
                  {(invoice.billing_counter_address || invoice.store_address) && (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 13, color: '#5a5750', lineHeight: 1.55, marginBottom: 6 }}>
                      <span style={{ color: '#8c6d46', marginTop: 2, flexShrink: 0 }}><IconPin /></span>
                      <span>{invoice.billing_counter_address || invoice.store_address}</span>
                    </div>
                  )}
                  {invoice.store_phone && (
                    <div style={{ fontSize: 13, color: '#5a5750' }}>Phone: {invoice.store_phone}</div>
                  )}
                </>
              ) : (
                <>
                  <div style={{ fontSize: 10, fontWeight: 700, color: '#8c6d46', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 10 }}>
                    Ship To
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#1e1b18', marginBottom: 6 }}>{invoice.customer_name || 'Customer'}</div>
                  {addr && (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 13, color: '#5a5750', lineHeight: 1.55, marginBottom: 6 }}>
                      <span style={{ color: '#8c6d46', marginTop: 2, flexShrink: 0 }}><IconPin /></span>
                      <span>{addr}</span>
                    </div>
                  )}
                  {invoice.customer_phone && (
                    <div style={{ fontSize: 13, color: '#5a5750' }}>Phone: {invoice.customer_phone}</div>
                  )}
                </>
              )}
            </div>

            <div style={{ padding: '22px 28px', background: '#faf9f6' }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#8c6d46', letterSpacing: '0.14em', textTransform: 'uppercase', marginBottom: 10 }}>
                Invoice Summary
              </div>
              {[
                ['Invoice No.', `#${invoice.invoice_number}`],
                ['Order ID', `#${invoice.order_id}`],
                ['Invoice Date', fmtDate(invoice.date || invoice.created_at)],
                ['Payment Method', payMethod],
                ['Items Count', `${(invoice.items || []).reduce((s, it) => s + Number(it.quantity || 1), 0)} unit(s)`],
              ].map(([label, val]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '5px 0', borderBottom: '1px solid #ece7df', fontSize: 12.5 }}>
                  <span style={{ color: '#6d665c' }}>{label}</span>
                  <span style={{ fontWeight: 600, color: '#1e1b18', textAlign: 'right', wordBreak: 'break-all' }}>{val}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Items Table */}
          <div style={{ padding: '24px 32px 0', overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 620 }}>
              <thead>
                <tr style={{ background: '#1e1b18' }}>
                  <th style={{ padding: '11px 10px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#faf7f2', letterSpacing: '0.08em', width: 42 }}>#</th>
                  <th style={{ padding: '11px 12px', textAlign: 'left', fontSize: 11, fontWeight: 700, color: '#faf7f2', letterSpacing: '0.08em' }}>PRODUCT DETAILS</th>
                  <th style={{ padding: '11px 10px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#faf7f2', letterSpacing: '0.08em', width: 85 }}>SIZE</th>
                  <th style={{ padding: '11px 10px', textAlign: 'center', fontSize: 11, fontWeight: 700, color: '#faf7f2', letterSpacing: '0.08em', width: 70 }}>QTY</th>
                  <th style={{ padding: '11px 12px', textAlign: 'right', fontSize: 11, fontWeight: 700, color: '#faf7f2', letterSpacing: '0.08em', width: 125 }}>UNIT PRICE</th>
                  <th style={{ padding: '11px 12px', textAlign: 'right', fontSize: 11, fontWeight: 700, color: '#faf7f2', letterSpacing: '0.08em', width: 130 }}>TOTAL</th>
                </tr>
              </thead>
              <tbody>
                {(invoice.items || []).map((item, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #e6e0d8', background: idx % 2 === 0 ? '#ffffff' : '#faf9f6' }}>
                    <td style={{ padding: '14px 10px', textAlign: 'center', fontSize: 13, color: '#6d665c', fontWeight: 600 }}>{idx + 1}</td>
                    <td style={{ padding: '14px 12px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.title || 'Product'}
                            style={{ width: 48, height: 48, objectFit: 'cover', borderRadius: 6, border: '1px solid #e6e0d8', flexShrink: 0 }}
                          />
                        ) : null}
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: '#1e1b18' }}>{item.title || 'Product'}</div>
                          {(item.sku || item.color) && (
                            <div style={{ fontSize: 11.5, color: '#7a7267', marginTop: 3 }}>
                              {[item.sku ? `SKU: ${item.sku}` : null, item.color ? `Colour: ${item.color}` : null].filter(Boolean).join('  |  ')}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '14px 10px', textAlign: 'center' }}>
                      <span style={{ padding: '3px 10px', background: '#f5f0e8', borderRadius: 4, fontSize: 12, fontWeight: 600, color: '#1e1b18' }}>
                        {item.size || '-'}
                      </span>
                    </td>
                    <td style={{ padding: '14px 10px', textAlign: 'center', fontSize: 14, fontWeight: 700, color: '#1e1b18' }}>{item.quantity || 1}</td>
                    <td style={{ padding: '14px 12px', textAlign: 'right', fontSize: 13.5, color: '#5a5750', whiteSpace: 'nowrap' }}>{Rs(item.price)}</td>
                    <td style={{ padding: '14px 12px', textAlign: 'right', fontSize: 14, fontWeight: 700, color: '#1e1b18', whiteSpace: 'nowrap' }}>
                      {Rs((item.price || 0) * (item.quantity || 1))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals + Verification QR Row */}
          <div style={{ padding: '24px 32px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 28, borderBottom: '1px solid #e6e0d8' }}>
            {/* QR & Verification */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 16, flex: '1 1 280px', padding: 16, background: '#faf9f6', border: '1px solid #e6e0d8', borderRadius: 8 }}>
              <img
                src={qrImageUrl}
                alt="Invoice QR"
                style={{ width: 84, height: 84, borderRadius: 4, background: '#fff', border: '1px solid #e6e0d8', flexShrink: 0 }}
              />
              <div style={{ fontSize: 12, color: '#5a5750', lineHeight: 1.6 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#1e1b18', marginBottom: 4 }}>Verified Digital Invoice</div>
                <div>Scan QR code to open this official Shri Ram Clothings invoice anytime.</div>
                <div style={{ marginTop: 4, fontFamily: 'monospace', fontSize: 11, color: '#8c6d46' }}>Ref: {invoice.invoice_number}</div>
              </div>
            </div>

            {/* Financial Totals */}
            <div style={{ width: '100%', maxWidth: 340, flex: '0 1 340px' }}>
              {[
                ['Taxable / Subtotal', Rs(subtotal), false],
                discount > 0 ? ['Discount' + (invoice.coupon_code ? ` (${invoice.coupon_code})` : ''), '- ' + Rs(discount), 'discount'] : null,
                taxAmt > 0 ? ['Applicable Tax', Rs(taxAmt), false] : null,
                ['Shipping Charges', shipping === 0 ? 'FREE' : Rs(shipping), false],
              ]
                .filter(Boolean)
                .map(([label, val, type]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '7px 4px', borderBottom: '1px solid #ece7df', fontSize: 13 }}>
                    <span style={{ color: '#5a5750' }}>{label}</span>
                    <span style={{ fontWeight: 600, color: type === 'discount' ? '#b93829' : '#1e1b18' }}>{val}</span>
                  </div>
                ))}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', background: '#1e1b18', borderRadius: 6, marginTop: 10 }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: '#faf7f2' }}>Grand Total</span>
                <span style={{ fontSize: 19, fontWeight: 800, color: '#c9a96e' }}>{Rs(total)}</span>
              </div>
            </div>
          </div>

          {/* 4-Pillar Trust Strip */}
          <div style={{ padding: '16px 32px', background: '#faf9f6', borderBottom: '1px solid #e6e0d8', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            {['Free Shipping Above Rs.999', 'Trusted Quality & Craft', 'No Return / No Exchanges', 'Dedicated Customer Support'].map((item) => (
              <div key={item} style={{ padding: '9px 12px', background: '#f5f0e8', border: '1px solid #e6e0d8', borderRadius: 6, textAlign: 'center', fontSize: 12, fontWeight: 600, color: '#1e1b18' }}>
                {item}
              </div>
            ))}
          </div>

          {/* Terms & Footer */}
          <div style={{ padding: '22px 32px', background: '#f5f0e8', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 20 }}>
            <div style={{ fontSize: 12, color: '#5a5750', lineHeight: 1.7, maxWidth: 520 }}>
              <div style={{ fontWeight: 700, color: '#1e1b18', marginBottom: 4 }}>Terms &amp; Notes</div>
              <div>- This invoice is computer generated and does not require a physical signature.</div>
              <div>- No Return / No Exchanges policy applies as per Shri Ram Clothings terms.</div>
              <div>- Support: support@shriramclothings.in &nbsp;|&nbsp; +91 79846 26447</div>
            </div>
            <div style={{ textAlign: 'right', marginLeft: 'auto' }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#1e1b18', letterSpacing: '0.08em' }}>STYLE | COMFORT | CONFIDENCE</div>
              <div style={{ fontSize: 11, fontWeight: 600, color: '#8c6d46', marginTop: 3 }}>TEAM SHRI RAM CLOTHINGS</div>
              <div style={{ fontSize: 11, color: '#6d665c', marginTop: 4 }}>Technology &amp; Operations Partner: Dinesh Global Enterprise Private Limited</div>
            </div>
          </div>
        </div>

        {/* Bottom Download Banner */}
        <div className="no-print" style={{ marginTop: 18, background: '#fff', borderRadius: 10, border: '1px solid #e6e0d8', padding: '18px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 14 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#1e1b18', marginBottom: 2 }}>Save a copy of your invoice</div>
            <div style={{ fontSize: 12.5, color: '#6d665c' }}>Download the official commercial PDF invoice for your records</div>
          </div>
          <button
            onClick={handleDownload}
            disabled={downloading}
            className="inv-btn-primary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '11px 22px',
              background: '#1e1b18',
              color: '#faf7f2',
              border: 'none',
              borderRadius: 6,
              fontSize: 13,
              fontWeight: 700,
              cursor: downloading ? 'not-allowed' : 'pointer',
              opacity: downloading ? 0.6 : 1,
              whiteSpace: 'nowrap',
            }}
          >
            <IconDownload />
            {downloading ? 'Preparing PDF...' : 'Download Invoice PDF'}
          </button>
        </div>
      </div>
    </div>
  );
}
