import { Link } from 'react-router-dom';
import { Clock, Ban, ShieldAlert, ShoppingBag, ArrowRight, Package } from 'lucide-react';

function OutcomeShell({ icon: Icon, iconColor, eyebrow, title, message, orderId, primaryLink, primaryLabel }) {
  return (
    <div style={{ minHeight: '100vh', background: '#f5f0e8', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 16px' }}>
      <div style={{
        background: '#faf9f7', padding: '46px 36px', maxWidth: 460, width: '100%',
        textAlign: 'center', border: '1px solid #e6e0d8',
        boxShadow: '0 20px 60px rgba(26,26,24,0.1)',
      }}>
        <div style={{
          width: 64, height: 64, border: `1px solid ${iconColor}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 22px',
        }}>
          <Icon size={28} color={iconColor} strokeWidth={1.6} />
        </div>
        <div style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 10, letterSpacing: '0.26em', textTransform: 'uppercase', color: iconColor, marginBottom: 10 }}>
          {eyebrow}
        </div>
        <h1 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 30, fontWeight: 600, color: '#1a1a18', marginBottom: 10 }}>
          {title}
        </h1>
        <p style={{ color: '#5a5750', fontSize: 13.5, lineHeight: 1.6, marginBottom: 24 }}>{message}</p>
        {orderId && (
          <div style={{ background: '#f2ede6', border: '1px solid #e6e0d8', padding: '10px 14px', fontSize: 12.5, marginBottom: 24, color: '#1a1a18' }}>
            Order Reference: <strong style={{ fontFamily: 'monospace' }}>#{orderId}</strong>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <Link to={primaryLink} className="btn-primary" style={{ padding: '13px', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <ShoppingBag size={14} /> {primaryLabel}
          </Link>
          <Link to="/orders" className="btn-outline" style={{ padding: '13px', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Package size={14} /> View My Orders
          </Link>
          <Link to="/contact" style={{ fontSize: 11.5, color: '#8c877e', marginTop: 4, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, textDecoration: 'none' }}>
            Need Help? Contact Support <ArrowRight size={12} />
          </Link>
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
      eyebrow="Session Expired"
      title="Payment Window Closed"
      message="Your 5-minute UPI payment session elapsed and was automatically released. If money was deducted from your bank, please contact support with your UTR number."
      orderId={params.get('orderId')}
      primaryLink="/cart"
      primaryLabel="Return to Cart & Retry"
    />
  );
}

export function OrderCancelled() {
  const params = new URLSearchParams(window.location.search);
  return (
    <OutcomeShell
      icon={Ban}
      iconColor="#8c6d46"
      eyebrow="Checkout Cancelled"
      title="Order Not Completed"
      message="You cancelled the payment session. No payment was charged. You can restart checkout or choose Cash on Delivery anytime."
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
      iconColor="#b93829"
      eyebrow="Manual Verification"
      title="Payment Under Review"
      message="Our payment verification engine flagged this transaction for manual bank verification. Your order is safely held — no duplicate payment is needed while we confirm."
      orderId={params.get('orderId')}
      primaryLink="/orders"
      primaryLabel="Check Order Status"
    />
  );
}
