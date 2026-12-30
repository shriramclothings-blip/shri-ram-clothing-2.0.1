import { Link, useLocation } from 'react-router-dom';
import { Home, Grid3X3, Flame, Package, ShoppingCart } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export default function MobileBottomNav() {
  const { pathname } = useLocation();
  const { cartCount } = useStore();

  // Hide on admin console for maximum workspace height
  if (pathname.startsWith('/admin')) return null;

  const items = [
    { to: '/', label: 'Home', Icon: Home, active: pathname === '/' },
    { to: '/shop', label: 'Shop', Icon: Grid3X3, active: pathname === '/shop' },
    { to: '/deals', label: 'Deals', Icon: Flame, active: pathname === '/deals' },
    { to: '/orders', label: 'Orders', Icon: Package, active: pathname.startsWith('/order') },
    { to: '/cart', label: 'Cart', Icon: ShoppingCart, active: pathname === '/cart', badge: cartCount },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur border-t border-[#ECE9F0] shadow-[0_-4px_16px_rgba(45,10,78,0.06)] safe-area-bottom"
    >
      <div className="grid grid-cols-5 h-16">
        {items.map(({ to, label, Icon, active, badge }) => (
          <Link
            key={to}
            to={to}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
              active ? 'text-[#2D0A4E]' : 'text-[#787185]'
            }`}
          >
            {active && <span className="absolute top-0 w-8 h-0.5 rounded-full bg-[#2D0A4E]" />}
            <span className="relative">
              <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.7} />
              {badge > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#2D0A4E] text-white text-[9px] font-bold flex items-center justify-center">
                  {badge}
                </span>
              )}
            </span>
            <span>{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  );
}
