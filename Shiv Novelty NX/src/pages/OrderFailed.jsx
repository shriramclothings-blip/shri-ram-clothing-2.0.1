import { useLocation, Link } from 'react-router-dom';
import { XCircle, ArrowRight, ShoppingBag, ShieldCheck } from 'lucide-react';

const NAVY = '#0F2142';
const MAGENTA = '#9D174D';

export default function OrderFailed() {
  const { state } = useLocation();
  const params = new URLSearchParams(window.location.search);
  const message = state?.message || params.get('reason')
    || 'Your online UPI payment could not be completed. No money was charged to your order. Please try again.';
  const orderId = state?.orderId || params.get('orderId');

  return (
    <div style={{ minHeight: '100vh', background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
      <div style={{
        background: '#fff', borderRadius: 18, padding: '42px 32px', maxWidth: 480, width: '100%',
        textAlign: 'center', boxShadow: '0 22px 60px rgba(15,33,66,0.1)', border: '1px solid #e2e8f0',
      }}>
        <div style={{ width: 72, height: 72, background: '#fee2e2', border: '2px solid #ef4444', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px' }}>
          <XCircle size={36} color="#dc2626" />
        </div>
        <h1 style={{ fontSize: 26, fontWeight: 900, color: NAVY, marginBottom: 8 }}>Payment Failed</h1>
        <p style={{ color: '#475569', fontSize: 13.5, lineHeight: 1.6, marginBottom: orderId ? 14 : 24 }}>{message}</p>
        {orderId && (
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 9, padding: '9px 14px', fontSize: 12.5, color: NAVY, marginBottom: 22 }}>
            Order Ref: <strong style={{ fontFamily: 'ui-monospace, monospace' }}>#{orderId}</strong>
          </div>
        )}

        <div style={{ display: 'grid', gap: 10 }}>
          <Link to="/checkout" state={{ items: state?.items || [], subtotal: state?.subtotal, discount: state?.discount, coupon_code: state?.coupon_code }}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '13px', borderRadius: 10, background: MAGENTA, color: '#fff', fontWeight: 700, fontSize: 13.5, textDecoration: 'none' }}>
            <ShoppingBag size={16} /> Retry Online UPI Payment
          </Link>
          <Link to="/orders" style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '12px', borderRadius: 10, background: '#f8fafc', color: NAVY, border: '1.5px solid #cbd5e1', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>
            <ArrowRight size={16} /> View My Orders
          </Link>
        </div>

        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #e2e8f0', fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
          <ShieldCheck size={13} color="#16a34a" /> Support: +91 79846 26447 · support@shivnoveltynx.com
        </div>
      </div>
    </div>
  );
}
