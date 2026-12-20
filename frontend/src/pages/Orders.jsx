import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Package, ChevronDown, ChevronUp, ShoppingBag, Truck, Download } from 'lucide-react';
import api from '../utils/api';

const STATUS_STYLE = {
  pending:    { bg: '#fef9c3', color: '#854d0e', dot: '#eab308' },
  confirmed:  { bg: '#dbeafe', color: '#1e40af', dot: '#3b82f6' },
  processing: { bg: '#f3e8ff', color: '#6b21a8', dot: '#a855f7' },
  shipped:    { bg: '#e0e7ff', color: '#3730a3', dot: '#6366f1' },
  delivered:  { bg: '#dcfce7', color: '#166534', dot: '#22c55e' },
  cancelled:  { bg: '#fee2e2', color: '#991b1b', dot: '#ef4444' },
  refunded:   { bg: '#f3f4f6', color: '#374151', dot: '#9ca3af' },
};

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [downloading, setDownloading] = useState(null);

  useEffect(() => {
    api.get('/orders/my').then(r => setOrders(r.data)).finally(() => setLoading(false));
  }, []);

  const handleDownloadInvoice = async (orderId, invoiceNumber) => {
    try {
      setDownloading(orderId);
      const response = await api.get(`/invoices/download/${orderId}`, {
        responseType: 'blob',
      });
      
      // Create blob link to download
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Invoice_${invoiceNumber || orderId}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Download failed:', error);
      alert('Failed to download invoice. Please try again.');
    } finally {
      setDownloading(null);
    }
  };

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="spinner" />
    </div>
  );

  return (
    <div style={{ minHeight: '100vh', background: '#f9fafb', padding: 'clamp(20px, 4vw, 40px) 0 60px' }}>
      <div className="wrap" style={{ maxWidth: 720 }}>
        <div style={{ marginBottom: 28 }}>
          <h1 className="font-display" style={{ fontSize: 'clamp(22px, 4vw, 30px)', fontWeight: 900, color: '#111827' }}>My Orders</h1>
          <p style={{ fontSize: 13, color: '#9ca3af', marginTop: 4 }}>{orders.length} order{orders.length !== 1 ? 's' : ''} placed</p>
        </div>

        {!orders.length ? (
          <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #f3f4f6', padding: '64px 24px', textAlign: 'center' }}>
            <div style={{ width: 60, height: 60, background: '#f9fafb', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
              <ShoppingBag size={26} color="#d1d5db" />
            </div>
            <p style={{ fontWeight: 600, color: '#374151', marginBottom: 6 }}>No orders yet</p>
            <p style={{ fontSize: 13, color: '#9ca3af', marginBottom: 24 }}>Your order history will appear here</p>
            <Link to="/shop" className="btn-orange" style={{ padding: '11px 32px', borderRadius: 12, fontSize: 14, display: 'inline-flex' }}>Start Shopping</Link>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {orders.map(order => {
              const s = STATUS_STYLE[order.status] || STATUS_STYLE.pending;
              const isOpen = expanded === order.id;
              return (
                <div key={order.id} style={{ background: '#fff', borderRadius: 16, border: '1px solid #f3f4f6', overflow: 'hidden' }}>
                  <button onClick={() => setExpanded(isOpen ? null : order.id)}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 16px', background: 'none', border: 'none', cursor: 'pointer', textAlign: 'left', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                      <div style={{ width: 38, height: 38, background: '#f9fafb', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <Package size={17} color="#9ca3af" />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <p style={{ fontWeight: 700, color: '#111827', fontSize: 13, fontFamily: 'monospace', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>#{order.order_id}</p>
                        <p style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>
                          {new Date(order.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </p>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, padding: '4px 8px', borderRadius: 100, background: s.bg, color: s.color, textTransform: 'capitalize', whiteSpace: 'nowrap' }}>
                        <span style={{ width: 5, height: 5, borderRadius: '50%', background: s.dot, flexShrink: 0 }} />
                        {order.status}
                      </span>
                      <span style={{ fontWeight: 700, color: '#111827', fontSize: 13, whiteSpace: 'nowrap' }}>₹{order.total}</span>
                      {isOpen ? <ChevronUp size={14} color="#9ca3af" /> : <ChevronDown size={14} color="#9ca3af" />}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="fade-in" style={{ borderTop: '1px solid #f3f4f6', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {order.items?.map((item, i) => (
                          <div key={i} style={{ display: 'flex', gap: 12 }}>
                            <img src={item.image_url || 'https://placehold.co/48x56/f5f5f5/999?text=IMG'} alt=""
                              style={{ width: 44, height: 52, objectFit: 'cover', borderRadius: 8, flexShrink: 0, background: '#f9fafb' }} />
                            <div>
                              <p style={{ fontSize: 13, fontWeight: 500, color: '#111827' }}>{item.title}</p>
                              <p style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>
                                {[item.color ? `Colour: ${item.color}` : null, `Size: ${item.size}`, `Qty: ${item.quantity}`, item.sku ? `SKU: ${item.sku}` : null].filter(Boolean).join(' · ')}
                              </p>
                              <p style={{ fontSize: 13, fontWeight: 700, color: '#111827', marginTop: 2 }}>{item.price * item.quantity}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div style={{ background: '#f9fafb', borderRadius: 10, padding: '12px 14px', fontSize: 12 }}>
                        <p style={{ fontWeight: 700, color: '#374151', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Delivery Details</p>
                        <p style={{ color: '#374151' }}><strong>{order.full_name}</strong> ?? {order.mobile}</p>
                        <p style={{ color: '#6b7280', marginTop: 3 }}>{order.address}, {order.city}, {order.state}  {order.pincode}</p>
                        <p style={{ color: '#6b7280', marginTop: 6 }}>Payment: <span style={{ fontWeight: 600, color: order.payment_status === 'paid' ? '#16a34a' : '#d97706' }}>{order.payment_status}</span></p>
                        {order.tracking_id && (
                          <p style={{ color: '#6b7280', marginTop: 4 }}>Tracking: <span style={{ fontWeight: 700, color: '#c9a96e' }}>{order.tracking_id}</span> ?? {order.courier_name}</p>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <Link to={`/track-order/${order.id}`}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 10, background: '#c9a96e', color: '#fff', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>
                          <Truck size={14} /> Track Order
                        </Link>

                        {/* Invoice download – only download, no email/whatsapp for customers */}
                        {order.invoice_number && (
                          <button onClick={() => handleDownloadInvoice(order.id, order.invoice_number)}
                            disabled={downloading === order.id}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 10, background: '#111827', color: '#fff', fontSize: 13, fontWeight: 600, border: 'none', cursor: downloading === order.id ? 'not-allowed' : 'pointer', opacity: downloading === order.id ? 0.6 : 1 }}>
                            {downloading === order.id ? 'Downloading…' : <><Download size={14} /> Invoice</>}
                          </button>
                        )}

                        {!['shipped','delivered','cancelled','refunded'].includes(order.status) && (
                          <Link to={`/track-order/${order.id}`}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 16px', borderRadius: 10, border: '1.5px solid #ef4444', color: '#ef4444', fontSize: 13, fontWeight: 600, textDecoration: 'none', background: '#fff' }}>
                            Cancel
                          </Link>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
