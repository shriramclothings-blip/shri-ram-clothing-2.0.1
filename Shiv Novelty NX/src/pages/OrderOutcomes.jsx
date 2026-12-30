import { Link } from 'react-router-dom';
import { Clock, Ban, ShieldAlert, ShoppingBag, ArrowRight, Package, ShieldCheck } from 'lucide-react';

const NAVY = '#0F2142';
const MAGENTA = '#9D174D';

function OutcomeShell({ icon: Icon, iconColor, iconBg, eyebrow, title, message, orderId, primaryLink, primaryLabel }) {
  return (
    <div style={{ minHeight: '100vh', background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 16px' }}>
      <div style={{
        background: '#ffffff', padding: '44px 34px', maxWidth: 470, width: '100%',
        textAlign: 'center', borderRadius: 18, border: '1px solid #e2e8f0',
        boxShadow: '0 22px 60px rgba(15,33,66,0.1)',
      }}>
        <div style={{
          width: 68, height: 68, borderRadius: '50%', background: iconBg,
          border: `2px solid ${iconColor}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 20px',
        }}>
          <Icon size={30} color={iconColor} strokeWidth={2} />
        </div>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: iconColor, marginBottom: 8 }}>
          {eyebrow}
        </div>
        <h1 style={{ fontSize: 27, fontWeight: 900, color: NAVY, marginBottom: 10, letterSpacing: '-0.02em' }}>
          {title}
        </h1>
        <p style={{ color: '#475569', fontSize: 13.5, lineHeight: 1.6, marginBottom: 22 }}>{message}</p>
        {orderId && (
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 9, padding: '10px 14px', fontSize: 12.5, marginBottom: 22, color: NAVY }}>
            Order Reference: <strong style={{ fontFamily: 'ui-monospace, monospace' }}>#{orderId}</strong>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Link to={primaryLink} style={{
            padding: '13px', borderRadius: 10, background: MAGENTA, color: '#fff',
            fontSize: 13, fontWeight: 700, textDecoration: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          }}>
            <ShoppingBag size={15} /> {primaryLabel}
          </Link>
          <Link to="/orders" style={{
            padding: '12px', borderRadius: 10, background: '#fff', color: NAVY,
            border: '1.5px solid #cbd5e1', fontSize: 13, fontWeight: 700, textDecoration: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          }}>
            <Package size={15} /> View My Orders
          </Link>
          <Link to="/contact" style={{ fontSize: 12, fontWeight: 600, color: '#64748b', marginTop: 4, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, textDecoration: 'none' }}>
            Need Help? Contact Support <ArrowRight size={13} />
          </Link>
        </div>
        <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid #e2e8f0', fontSize: 11, color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
          <ShieldCheck size={13} color="#16a34a" /> Support: +91 79846 26447 · support@shivnoveltynx.com
        </div>
      </div>
    </div>
  );
}

export function OrderExpired() {
  const params = new URLSearchParams(window.location.search);
  return (
    <OutcomeShell
      icon={Clock}
      iconColor="#d97706"
      iconBg="#fffbeb"
      eyebrow="Session Expired"
      title="Payment Window Closed"
      message="Your 5-minute online UPI payment window elapsed and was automatically released. If money was deducted from your bank, please contact support with your UTR number."
      orderId={params.get('orderId')}
      primaryLink="/cart"
      primaryLabel="Return to Cart & Retry UPI"
    />
  );
}

export function OrderCancelled() {
  const params = new URLSearchParams(window.location.search);
  return (
    <OutcomeShell
      icon={Ban}
      iconColor="#64748b"
      iconBg="#f1f5f9"
      eyebrow="Checkout Cancelled"
      title="Order Not Completed"
      message="You cancelled the online UPI payment session. No payment was charged. You can restart checkout and pay securely online anytime."
      orderId={params.get('orderId')}
      primaryLink="/shop"
      primaryLabel="Continue Shopping"
    />
  );
}

export function OrderSuspicious() {
  const params = new URLSearchParams(window.location.search);
  return (
    <OutcomeShell
      icon={ShieldAlert}
      iconColor="#dc2626"
      iconBg="#fef2f2"
      eyebrow="Manual Verification"
      title="Payment Under Review"
      message="Our payment verification engine flagged this transaction for manual bank verification. Your order is safely held — no duplicate payment is needed while we confirm."
      orderId={params.get('orderId')}
      primaryLink="/orders"
      primaryLabel="Check Order Status"
    />
  );
}
