import { useLocation, Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import api from '../utils/api';
import { CheckCircle2, Clock, Package, ArrowRight, Truck, ShieldCheck } from 'lucide-react';

const NAVY = '#0F2142';
const MAGENTA = '#9D174D';

export default function OrderSuccess() {
  const { state } = useLocation();
  const orderFromState = state?.order;
  const utrFromState = state?.utr;
  const [order, setOrder] = useState(orderFromState || null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get('orderId') || orderFromState?.id;
    if (orderId && !orderFromState) {
      api.get(`/orders/${orderId}`).then((r) => setOrder(r.data)).catch(() => {});
    }
  }, [orderFromState]);

  const params = new URLSearchParams(window.location.search);
  const utr = utrFromState || params.get('utr') || order?.youpi_utr || null;
  const isPendingVerification =
    order?.payment_status === 'pending_verification' ||
    order?.payment_status === 'under_investigation' ||
    state?.pendingVerification;

  return (
    <div style={{ minHeight: '100vh', background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 16px' }}>
      <div style={{
        background: '#ffffff', padding: '42px 34px', maxWidth: 480, width: '100%',
        textAlign: 'center', borderRadius: 18, border: '1px solid #e2e8f0',
        boxShadow: '0 22px 60px rgba(15,33,66,0.1)',
      }}>
        <div style={{
          width: 68, height: 68, borderRadius: '50%',
          background: isPendingVerification ? '#fffbeb' : '#dcfce7',
          border: `2px solid ${isPendingVerification ? '#f59e0b' : '#16a34a'}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px',
        }}>
          {isPendingVerification
            ? <Clock size={32} color="#d97706" strokeWidth={2} />
            : <CheckCircle2 size={34} color="#16a34a" strokeWidth={2.2} />}
        </div>

        <div style={{
          display: 'inline-block', fontSize: 11, fontWeight: 800, letterSpacing: '0.12em',
          textTransform: 'uppercase', padding: '4px 12px', borderRadius: 99, marginBottom: 12,
          background: isPendingVerification ? '#fef3c7' : '#dcfce7',
          color: isPendingVerification ? '#92400e' : '#166534',
        }}>
          {isPendingVerification ? 'Verification Pending' : 'Order Confirmed'}
        </div>

        <h1 style={{ fontSize: 28, fontWeight: 900, color: NAVY, marginBottom: 8, letterSpacing: '-0.02em' }}>
          {isPendingVerification ? 'Payment Submitted!' : 'Thank You for Shopping!'}
        </h1>
        <p style={{ color: '#475569', fontSize: 13.5, marginBottom: 24, lineHeight: 1.6 }}>
          {isPendingVerification
            ? 'Your online UPI payment reference has been recorded. Our team will verify it against our bank statement and confirm your order shortly.'
            : 'Your SHIV NOVELTY NX order has been confirmed and is being carefully packed for dispatch.'}
        </p>

        {order && (
          <div style={{ background: '#f8fafc', padding: '18px 20px', borderRadius: 12, marginBottom: 24, textAlign: 'left', border: '1px solid #e2e8f0' }}>
            {[
              ['Order Reference', `#${order.order_id}`],
              ['Total Paid', `₹${Number(order.total).toLocaleString('en-IN')}`],
              ['Payment Method', order.payment_method === 'youpi_upi' ? 'Direct UPI (Online)' : String(order.payment_method || 'Online UPI').toUpperCase()],
              ['Payment Status', (order.payment_status || 'pending').replace(/_/g, ' ')],
              ...(utr ? [['UTR Reference', utr]] : []),
              ['Order Status', order.status],
              ...(order.tracking_id ? [['Tracking ID', order.tracking_id]] : []),
            ].map(([label, value]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, fontSize: 13, gap: 10 }}>
                <span style={{ color: '#64748b', fontWeight: 500 }}>{label}</span>
                <span style={{
                  fontWeight: 700,
                  color: label === 'UTR Reference' || label === 'Tracking ID' ? MAGENTA : NAVY,
                  textTransform: label === 'UTR Reference' || label === 'Order Reference' ? 'none' : 'capitalize',
                  fontFamily: label === 'UTR Reference' || label === 'Order Reference' ? 'ui-monospace, monospace' : 'inherit',
                  fontSize: 12.5,
                }}>{value}</span>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {order && (
            <Link to={`/track-order/${order.id}`} style={{
              padding: '13px 16px', borderRadius: 10, background: NAVY, color: '#fff',
              fontSize: 13, fontWeight: 700, textDecoration: 'none',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            }}>
              <Truck size={15} /> Track My Order
            </Link>
          )}
          <Link to="/orders" style={{
            padding: '12px 16px', borderRadius: 10, background: '#fff', color: NAVY,
            border: '1.5px solid #cbd5e1', fontSize: 13, fontWeight: 700, textDecoration: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          }}>
            <Package size={15} /> View My Orders
          </Link>
          <Link to="/shop" style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            padding: '10px', fontSize: 12.5, fontWeight: 700, color: MAGENTA, textDecoration: 'none',
          }}>
            Continue Shopping <ArrowRight size={14} />
          </Link>
        </div>

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #e2e8f0', fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
          <ShieldCheck size={13} color="#16a34a" /> Support: +91 79846 26447 · support@shivnoveltynx.com
        </div>
      </div>
    </div>
  );
}
