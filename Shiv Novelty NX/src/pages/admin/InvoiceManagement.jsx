/**
 * Admin Invoice Management Panel
 * Search, view, download, and send invoices
 */

import { useState, useEffect } from 'react';
import { FileText, Search, Download, Mail, MessageCircle, RefreshCw, Barcode, Filter, TrendingUp, DollarSign, FileCheck, Clock, X } from 'lucide-react';
import api from '../../utils/api';

export default function InvoiceManagement() {
  const [invoices, setInvoices]       = useState([]);
  const [stats, setStats]             = useState(null);
  const [loading, setLoading]         = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters]         = useState({ status: '', payment_status: '', from_date: '', to_date: '' });
  const [pagination, setPagination]   = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });
  const [sending, setSending]         = useState(null);   // { orderId, method }
  const [downloading, setDownloading] = useState(null);
  const [barcodeModal, setBarcodeModal] = useState(null); // { invoiceNumber }
  const [toast, setToast]             = useState(null);   // { msg, ok }

  const showToast = (msg, ok = true) => {
    setToast({ msg, ok });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => { fetchStats(); fetchInvoices(); }, [pagination.page, filters]);

  const fetchStats = async () => {
    try { const r = await api.get('/invoices/admin/stats'); setStats(r.data.stats); } catch {}
  };

  const fetchInvoices = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({ page: pagination.page, limit: pagination.limit, ...filters, ...(searchQuery && { search: searchQuery }) });
      const r = await api.get(`/invoices/admin/all?${params}`);
      setInvoices(r.data.invoices);
      setPagination(prev => ({ ...prev, ...r.data.pagination }));
    } catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const handleSearch = (e) => { e.preventDefault(); setPagination(prev => ({ ...prev, page: 1 })); fetchInvoices(); };

  const handleDownload = async (orderId, invoiceNumber) => {
    try {
      setDownloading(orderId);
      const r = await api.get(`/invoices/admin/download/${orderId}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([r.data]));
      const a = document.createElement('a');
      a.href = url; a.download = `Invoice_${invoiceNumber}.pdf`;
      document.body.appendChild(a); a.click(); a.remove();
      window.URL.revokeObjectURL(url);
    } catch { showToast('Download failed', false); } finally { setDownloading(null); }
  };

  const handleSend = async (orderId, method) => {
    try {
      setSending({ orderId, method });
      await api.post(`/invoices/admin/send/${orderId}`, { method });
      showToast(`Invoice sent via ${method}`);
    } catch { showToast(`Failed to send via ${method}`, false); } finally { setSending(null); }
  };

  // Resend via BOTH email + WhatsApp
  const handleResendBoth = async (orderId) => {
    try {
      setSending({ orderId, method: 'both' });
      await api.post(`/invoices/admin/send/${orderId}`, { method: 'email' });
      await api.post(`/invoices/admin/send/${orderId}`, { method: 'whatsapp' });
      showToast('Invoice resent via Email + WhatsApp');
    } catch { showToast('Resend failed', false); } finally { setSending(null); }
  };

  const StatCard = ({ icon: Icon, label, value, subtext, color }) => (
    <div style={{ background: '#fff', borderRadius: 12, padding: 20, border: '1px solid #e5e7eb', display: 'flex', alignItems: 'flex-start', gap: 14 }}>
      <div style={{ width: 48, height: 48, borderRadius: 10, background: `${color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={22} color={color} />
      </div>
      <div>
        <p style={{ fontSize: 13, color: '#6b7280', marginBottom: 4 }}>{label}</p>
        <p style={{ fontSize: 24, fontWeight: 900, color: '#111827', marginBottom: 2 }}>{value}</p>
        {subtext && <p style={{ fontSize: 12, color: '#9ca3af' }}>{subtext}</p>}
      </div>
    </div>
  );

  const isSending = (id, m) => sending?.orderId === id && sending?.method === m;

  return (
    <div style={{ minHeight: '100vh', background: '#f9fafb', padding: 'clamp(20px,4vw,40px)' }}>
      <div style={{ maxWidth: 1400, margin: '0 auto' }}>

        {/* Toast */}
        {toast && (
          <div style={{ position: 'fixed', top: 24, right: 24, zIndex: 9999, padding: '12px 20px', borderRadius: 10, background: toast.ok ? '#111827' : '#ef4444', color: '#fff', fontSize: 13, fontWeight: 600, boxShadow: '0 4px 20px rgba(0,0,0,0.15)' }}>
            {toast.msg}
          </div>
        )}

        {/* Barcode Modal */}
        {barcodeModal && (
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 9998, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
               onClick={() => setBarcodeModal(null)}>
            <div style={{ background: '#fff', borderRadius: 16, padding: 36, textAlign: 'center', minWidth: 320 }} onClick={e => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                <h3 style={{ fontSize: 16, fontWeight: 700 }}>Invoice Barcode</h3>
                <button onClick={() => setBarcodeModal(null)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><X size={18} /></button>
              </div>
              {/* Render barcode via bwip-js canvas on client side */}
              <div style={{ background: '#f9fafb', borderRadius: 10, padding: 20, marginBottom: 12 }}>
                <img
                  src={`https://barcodeapi.org/api/128/${encodeURIComponent(barcodeModal.invoiceNumber)}`}
                  alt={barcodeModal.invoiceNumber}
                  style={{ maxWidth: 260, height: 70, objectFit: 'contain' }}
                  onError={e => { e.target.style.display='none'; }}
                />
              </div>
              <p style={{ fontSize: 15, fontWeight: 700, letterSpacing: 1, fontFamily: 'monospace', color: '#111827' }}>{barcodeModal.invoiceNumber}</p>
              <p style={{ fontSize: 11, color: '#9ca3af', marginTop: 4 }}>Order: #{barcodeModal.orderId}</p>
            </div>
          </div>
        )}

        {/* Header */}
        <div style={{ marginBottom: 32 }}>
          <h1 className="font-display" style={{ fontSize: 'clamp(24px,4vw,32px)', fontWeight: 900, color: '#111827', marginBottom: 6 }}>Invoice Management</h1>
          <p style={{ fontSize: 14, color: '#6b7280' }}>Download, resend, and manage all invoices</p>
        </div>

        {/* Stats */}
        {stats && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 16, marginBottom: 32 }}>
            <StatCard icon={FileCheck}  label="Total Invoices"    value={stats.total_invoices?.toLocaleString() || '0'} subtext={`${stats.today_invoices || 0} today`} color="#111827" />
            <StatCard icon={DollarSign} label="Total Revenue"     value={`Rs.${Number(stats.total_revenue||0).toLocaleString('en-IN')}`} subtext={`${stats.paid_invoices||0} paid`} color="#16a34a" />
            <StatCard icon={Clock}      label="Pending Payments"  value={stats.pending_invoices?.toLocaleString() || '0'} subtext="Awaiting payment" color="#f59e0b" />
            <StatCard icon={TrendingUp} label="This Month"        value={stats.month_invoices?.toLocaleString() || '0'} subtext="Last 30 days" color="#6366f1" />
          </div>
        )}

        {/* Search & Filters */}
        <div style={{ background: '#fff', borderRadius: 12, padding: 20, marginBottom: 20, border: '1px solid #e5e7eb' }}>
          <form onSubmit={handleSearch} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
            <div style={{ flex: '1 1 300px', position: 'relative' }}>
              <Search size={16} color="#9ca3af" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
              <input type="text" placeholder="Search invoice number, order ID, name…" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
                style={{ width: '100%', padding: '10px 12px 10px 38px', border: '1.5px solid #e5e7eb', borderRadius: 10, fontSize: 14 }} />
            </div>
            <button type="submit" style={{ padding: '10px 24px', background: '#111827', color: '#fff', border: 'none', borderRadius: 10, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>Search</button>
          </form>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <select value={filters.payment_status} onChange={e => setFilters(p => ({ ...p, payment_status: e.target.value }))}
              style={{ padding: '8px 12px', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 13 }}>
              <option value="">All Payments</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
            </select>
            <select value={filters.status} onChange={e => setFilters(p => ({ ...p, status: e.target.value }))}
              style={{ padding: '8px 12px', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 13 }}>
              <option value="">All Status</option>
              <option value="confirmed">Confirmed</option>
              <option value="processing">Processing</option>
              <option value="shipped">Shipped</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>
            <input type="date" value={filters.from_date} onChange={e => setFilters(p => ({ ...p, from_date: e.target.value }))}
              style={{ padding: '8px 12px', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 13 }} />
            <input type="date" value={filters.to_date} onChange={e => setFilters(p => ({ ...p, to_date: e.target.value }))}
              style={{ padding: '8px 12px', border: '1.5px solid #e5e7eb', borderRadius: 8, fontSize: 13 }} />
            {(filters.payment_status || filters.status || filters.from_date || filters.to_date) && (
              <button onClick={() => setFilters({ status: '', payment_status: '', from_date: '', to_date: '' })}
                style={{ padding: '8px 16px', border: '1.5px solid #e5e7eb', background: '#fff', borderRadius: 8, fontSize: 13, cursor: 'pointer' }}>
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #e5e7eb', overflow: 'hidden' }}>
          {loading ? (
            <div style={{ padding: 60, textAlign: 'center' }}><div className="spinner" style={{ margin: '0 auto' }} /></div>
          ) : invoices.length === 0 ? (
            <div style={{ padding: 60, textAlign: 'center' }}>
              <FileText size={48} color="#d1d5db" style={{ margin: '0 auto 16px' }} />
              <p style={{ fontSize: 15, fontWeight: 600, color: '#6b7280' }}>No invoices found</p>
            </div>
          ) : (
            <>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: '#111827' }}>
                      {['Invoice #','Customer','Date','Amount','Payment','Status','Actions'].map(h => (
                        <th key={h} style={{ padding: '13px 14px', textAlign: h === 'Actions' ? 'center' : 'left', fontSize: 11, fontWeight: 700, color: '#fff', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {invoices.map((inv, idx) => (
                      <tr key={inv.id} style={{ borderBottom: '1px solid #f3f4f6', background: idx % 2 === 0 ? '#fff' : '#fafafa' }}>

                        {/* Invoice # */}
                        <td style={{ padding: '13px 14px' }}>
                          <p style={{ fontSize: 12, fontWeight: 700, color: '#111827', fontFamily: 'monospace' }}>{inv.invoice_number}</p>
                          <p style={{ fontSize: 11, color: '#9ca3af', marginTop: 2, fontFamily: 'monospace' }}>#{inv.order_id}</p>
                        </td>

                        {/* Customer */}
                        <td style={{ padding: '13px 14px' }}>
                          <p style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>{inv.full_name}</p>
                          <p style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>{inv.mobile}</p>
                        </td>

                        {/* Date */}
                        <td style={{ padding: '13px 14px', fontSize: 12, color: '#6b7280', whiteSpace: 'nowrap' }}>
                          {new Date(inv.invoice_generated_at || inv.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </td>

                        {/* Amount */}
                        <td style={{ padding: '13px 14px', fontSize: 14, fontWeight: 700, color: '#111827', whiteSpace: 'nowrap' }}>
                          Rs. {Number(inv.total).toLocaleString('en-IN')}
                        </td>

                        {/* Payment status */}
                        <td style={{ padding: '13px 14px' }}>
                          <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700,
                            background: inv.payment_status === 'paid' ? '#dcfce7' : '#fef3c7',
                            color:      inv.payment_status === 'paid' ? '#166534' : '#92400e', textTransform: 'capitalize' }}>
                            {inv.payment_status}
                          </span>
                        </td>

                        {/* Order status */}
                        <td style={{ padding: '13px 14px' }}>
                          <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 700,
                            background: inv.status === 'delivered' ? '#dcfce7' : inv.status === 'cancelled' ? '#fee2e2' : '#dbeafe',
                            color:      inv.status === 'delivered' ? '#166534' : inv.status === 'cancelled' ? '#991b1b' : '#1e40af', textTransform: 'capitalize' }}>
                            {inv.status}
                          </span>
                        </td>

                        {/* Actions */}
                        <td style={{ padding: '13px 14px' }}>
                          <div style={{ display: 'flex', gap: 5, justifyContent: 'center', flexWrap: 'nowrap' }}>

                            {/* Download PDF */}
                            <button onClick={() => handleDownload(inv.id, inv.invoice_number)} disabled={downloading === inv.id}
                              title="Download PDF"
                              style={{ padding: '7px 10px', background: '#111827', color: '#fff', border: 'none', borderRadius: 7, cursor: downloading === inv.id ? 'not-allowed' : 'pointer', opacity: downloading === inv.id ? 0.5 : 1, display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
                              <Download size={13} /> PDF
                            </button>

                            {/* Resend Both */}
                            <button onClick={() => handleResendBoth(inv.id)} disabled={isSending(inv.id,'both')}
                              title="Resend via Email + WhatsApp"
                              style={{ padding: '7px 10px', background: '#6366f1', color: '#fff', border: 'none', borderRadius: 7, cursor: isSending(inv.id,'both') ? 'not-allowed' : 'pointer', opacity: isSending(inv.id,'both') ? 0.5 : 1, display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
                              <RefreshCw size={13} /> {isSending(inv.id,'both') ? '…' : 'Resend'}
                            </button>

                            {/* Email only */}
                            <button onClick={() => handleSend(inv.id, 'email')} disabled={isSending(inv.id,'email')}
                              title="Send via Email"
                              style={{ padding: '7px 8px', background: '#fff', color: '#6366f1', border: '1.5px solid #6366f1', borderRadius: 7, cursor: isSending(inv.id,'email') ? 'not-allowed' : 'pointer', opacity: isSending(inv.id,'email') ? 0.5 : 1, display: 'flex', alignItems: 'center' }}>
                              <Mail size={13} />
                            </button>

                            {/* WhatsApp only */}
                            <button onClick={() => handleSend(inv.id, 'whatsapp')} disabled={isSending(inv.id,'whatsapp')}
                              title="Send via WhatsApp"
                              style={{ padding: '7px 8px', background: '#fff', color: '#25D366', border: '1.5px solid #25D366', borderRadius: 7, cursor: isSending(inv.id,'whatsapp') ? 'not-allowed' : 'pointer', opacity: isSending(inv.id,'whatsapp') ? 0.5 : 1, display: 'flex', alignItems: 'center' }}>
                              <MessageCircle size={13} />
                            </button>

                            {/* Barcode */}
                            <button onClick={() => setBarcodeModal({ invoiceNumber: inv.invoice_number, orderId: inv.order_id })}
                              title="View Barcode"
                              style={{ padding: '7px 8px', background: '#fff', color: '#111827', border: '1.5px solid #e5e7eb', borderRadius: 7, cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                              <FileText size={13} />
                            </button>

                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {pagination.totalPages > 1 && (
                <div style={{ padding: 16, borderTop: '1px solid #e5e7eb', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <p style={{ fontSize: 13, color: '#6b7280' }}>
                    {((pagination.page-1)*pagination.limit)+1}–{Math.min(pagination.page*pagination.limit, pagination.total)} of {pagination.total}
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={() => setPagination(p => ({ ...p, page: p.page-1 }))} disabled={pagination.page === 1}
                      style={{ padding: '8px 16px', border: '1.5px solid #e5e7eb', background: '#fff', borderRadius: 8, fontSize: 13, cursor: pagination.page === 1 ? 'not-allowed' : 'pointer', opacity: pagination.page === 1 ? 0.4 : 1 }}>Prev</button>
                    <span style={{ padding: '8px 14px', fontSize: 13, fontWeight: 700, color: '#111827' }}>{pagination.page} / {pagination.totalPages}</span>
                    <button onClick={() => setPagination(p => ({ ...p, page: p.page+1 }))} disabled={pagination.page === pagination.totalPages}
                      style={{ padding: '8px 16px', border: '1.5px solid #e5e7eb', background: '#fff', borderRadius: 8, fontSize: 13, cursor: pagination.page === pagination.totalPages ? 'not-allowed' : 'pointer', opacity: pagination.page === pagination.totalPages ? 0.4 : 1 }}>Next</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

