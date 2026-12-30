import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import MobileBottomNav from './components/MobileBottomNav';
import ChatWidget from './components/ChatWidget';

const Home = lazy(() => import('./pages/Home'));
const Shop = lazy(() => import('./pages/Shop'));
const ProductDetail = lazy(() => import('./pages/ProductDetail'));
const Cart = lazy(() => import('./pages/Cart'));
const Checkout = lazy(() => import('./pages/Checkout'));
const OrderDetail = lazy(() => import('./pages/OrderDetail'));
const AdminPanel = lazy(() => import('./pages/AdminPanel'));
const Policies = lazy(() => import('./pages/Policies'));
const InvoiceVerify = lazy(() => import('./pages/InvoiceVerify'));
const Login = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Register })));
const Orders = lazy(() => import('./pages/AccountPages').then((m) => ({ default: m.Orders })));
const TrackOrder = lazy(() => import('./pages/AccountPages').then((m) => ({ default: m.TrackOrder })));
const Wishlist = lazy(() => import('./pages/AccountPages').then((m) => ({ default: m.Wishlist })));
const Profile = lazy(() => import('./pages/AccountPages').then((m) => ({ default: m.Profile })));
const Contact = lazy(() => import('./pages/StaticPages').then((m) => ({ default: m.Contact })));
const Deals = lazy(() => import('./pages/StorePages').then((m) => ({ default: m.Deals })));
const About = lazy(() => import('./pages/StorePages').then((m) => ({ default: m.About })));
const FAQ = lazy(() => import('./pages/StorePages').then((m) => ({ default: m.FAQ })));
const ForgotPassword = lazy(() => import('./pages/StorePages').then((m) => ({ default: m.ForgotPassword })));

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

function PageLoader() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3">
      <div className="snnx-spinner" />
      <p className="text-xs font-semibold text-[#6B6478]">Loading...</p>
    </div>
  );
}

export default function App() {
  const { pathname } = useLocation();
  const isAdminRoute = pathname.startsWith('/admin');

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <ScrollToTop />
      <Navbar />
      <div className="flex-1">
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/shop" element={<Shop />} />
            <Route path="/search" element={<Shop />} />
            <Route path="/deals" element={<Deals />} />
            <Route path="/product/:id" element={<ProductDetail />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/checkout" element={<Checkout />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/order/:id" element={<OrderDetail />} />
            <Route path="/track-order" element={<TrackOrder />} />
            <Route path="/order-track/:token" element={<TrackOrder />} />
            <Route path="/verify-invoice/:token" element={<InvoiceVerify />} />
            <Route path="/wishlist" element={<Wishlist />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/about" element={<About />} />
            <Route path="/faq" element={<FAQ />} />
            <Route path="/contact" element={<Contact />} />
            {/* All 9 Comprehensive Store Policies */}
            <Route path="/privacy" element={<Policies type="privacy" />} />
            <Route path="/terms" element={<Policies type="terms" />} />
            <Route path="/shipping-policy" element={<Policies type="shipping" />} />
            <Route path="/return-policy" element={<Policies type="return" />} />
            <Route path="/refund-policy" element={<Policies type="refund" />} />
            <Route path="/cancellation-policy" element={<Policies type="cancellation" />} />
            <Route path="/cookies-policy" element={<Policies type="cookies" />} />
            <Route path="/disclaimer" element={<Policies type="disclaimer" />} />
            <Route path="/legal" element={<Policies type="legal" />} />
            {/* Business Admin Console */}
            <Route path="/admin" element={<AdminPanel />} />
            <Route path="/admin/*" element={<AdminPanel />} />
            <Route path="*" element={<Home />} />
          </Routes>
        </Suspense>
      </div>
      {!isAdminRoute && <Footer />}
      <MobileBottomNav />
      {!isAdminRoute && <ChatWidget />}
    </div>
  );
}
