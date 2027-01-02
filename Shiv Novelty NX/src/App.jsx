// Shiv Novelty NX E-commerce - Main App Component
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { lazy, Suspense, useEffect } from 'react';
import { AuthProvider } from './context/AuthContext';
import { SiteSettingsProvider } from './context/SiteSettingsContext';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import ProtectedRoute from './components/ProtectedRoute';
import ScrollToTop from './components/ScrollToTop';
import PushPrompt from './components/PushPrompt';
import SeoManager from './components/SeoManager';
import ChatBot from './components/ChatBotDark';
import { validateProductionConfig } from './config/apiConfig';

const Home          = lazy(() => import('./pages/Home'));
const Shop          = lazy(() => import('./pages/Shop'));
const ProductDetail = lazy(() => import('./pages/ProductDetail'));
const Login         = lazy(() => import('./pages/Login'));
const Register      = lazy(() => import('./pages/Register'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword  = lazy(() => import('./pages/ResetPassword'));
const RecoveryKeyLogin = lazy(() => import('./pages/RecoveryKeyLogin'));
const Cart          = lazy(() => import('./pages/Cart'));
const Checkout      = lazy(() => import('./pages/Checkout'));
const OrderSuccess  = lazy(() => import('./pages/OrderSuccess'));
const OrderFailed   = lazy(() => import('./pages/OrderFailed'));
const OrderExpired    = lazy(() => import('./pages/OrderOutcomes').then(m => ({ default: m.OrderExpired })));
const OrderCancelled  = lazy(() => import('./pages/OrderOutcomes').then(m => ({ default: m.OrderCancelled })));
const OrderSuspicious = lazy(() => import('./pages/OrderOutcomes').then(m => ({ default: m.OrderSuspicious })));
const Orders        = lazy(() => import('./pages/Orders'));
const Wishlist      = lazy(() => import('./pages/Wishlist'));
const Profile       = lazy(() => import('./pages/Profile'));
const Contact       = lazy(() => import('./pages/Contact'));
const TrackQuery    = lazy(() => import('./pages/TrackQuery'));
const TrackOrder    = lazy(() => import('./pages/TrackOrder'));
const PublicOrderTracking = lazy(() => import('./pages/PublicOrderTracking'));
const PublicIdVerify      = lazy(() => import('./pages/PublicIdVerify'));
const PosCustomerDisplay  = lazy(() => import('./pages/pos/CustomerDisplay'));
const PrivateFileUpload   = lazy(() => import('./pages/PrivateFileUpload'));
const PrivacyPolicy     = lazy(() => import('./pages/legal/PrivacyPolicy'));
const TermsConditions   = lazy(() => import('./pages/legal/TermsConditions'));
const RefundPolicy      = lazy(() => import('./pages/legal/RefundPolicy'));
const ShippingPolicy    = lazy(() => import('./pages/legal/OtherPolicies').then(m => ({ default: m.ShippingPolicy })));
const CancellationPolicy = lazy(() => import('./pages/legal/OtherPolicies').then(m => ({ default: m.CancellationPolicy })));
const CookiesPolicy     = lazy(() => import('./pages/legal/OtherPolicies').then(m => ({ default: m.CookiesPolicy })));
const DisclaimerPolicy  = lazy(() => import('./pages/legal/MorePolicies').then(m => ({ default: m.DisclaimerPolicy })));
const LegalNotice       = lazy(() => import('./pages/legal/MorePolicies').then(m => ({ default: m.LegalNotice })));
const ReturnPolicy      = lazy(() => import('./pages/legal/MorePolicies').then(m => ({ default: m.ReturnPolicy })));
const AdminDashboard     = lazy(() => import('./pages/admin/AdminDashboard'));
const InfluencerDashboard = lazy(() => import('./pages/influencer/InfluencerDashboard'));
const MyBilling          = lazy(() => import('./pages/billing/MyBilling'));
const ScanQR             = lazy(() => import('./pages/billing/ScanQR'));
const DigitalInvoice     = lazy(() => import('./pages/billing/DigitalInvoice'));
const BillingHelp        = lazy(() => import('./pages/billing/BillingHelp'));
const InvoiceViewer      = lazy(() => import('./pages/InvoiceViewer'));
const InvoiceVerify      = lazy(() => import('./pages/InvoiceVerify'));

function Loader() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#faf9f6', gap: 20 }}>
      <div style={{ fontFamily: "'Playfair Display', Georgia, serif", fontWeight: 700, fontSize: 26, letterSpacing: '0.06em', color: '#1a1a18' }}>Shiv Novelty NX</div>
      <div className="spinner" style={{ borderColor: 'rgba(26,26,24,0.1)', borderTopColor: '#8c6d46', width: 28, height: 28 }} />
    </div>
  );
}

function Layout({ children, hideFooter }) {
  return (
    <>
      <Navbar />
      {children}
      {!hideFooter && <Footer />}
    </>
  );
}

export default function App() {
  // Persist 30-day influencer referral session if redirected from /inf/r/:refCode
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const infSess = params.get('inf_sess');
      const infRef = params.get('inf_ref');
      if (infSess) {
        localStorage.setItem(
          'snnx_inf_session',
          JSON.stringify({ token: infSess, ref: infRef || '', expiresAt: Date.now() + 30 * 86400000 })
        );
        params.delete('inf_sess');
        params.delete('inf_ref');
        const nextSearch = params.toString();
        const cleanUrl = `${window.location.pathname}${nextSearch ? '?' + nextSearch : ''}${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
      }
    } catch {}
  }, []);

  // Validate production configuration on app start
  useEffect(() => {
    if (import.meta.env.MODE === 'production') {
      try {
        validateProductionConfig();
      } catch (error) {
        console.error('Configuration validation failed:', error);
      }
    }

    // Inject site-wide Organization + ClothingStore schema once on mount
    const SITE = 'https://www.shivnoveltynx.in';
    const orgSchema = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type':       ['Organization', 'Store'],
          '@id':         `${SITE}/#organization`,
          name:          'SHIV NOVELTY NX',
          url:           `${SITE}/`,
          logo: {
            '@type':     'ImageObject',
            contentUrl:  `${SITE}/images/hero-beauty.jpg`,
            url:         `${SITE}/`,
            caption:     'SHIV NOVELTY NX Official Store',
          },
          image:         `${SITE}/images/hero-beauty.jpg`,
          description:   'SHIV NOVELTY NX — Beauty & Personal Care, Jewellery & Imitation Jewellery, Hair Accessories, Daily Essentials, Electronics & Gadgets, and General Purpose Tools.',
          address: {
            '@type':           'PostalAddress',
            streetAddress:     'Shiv Novelty NX Retail Hub',
            addressLocality:   'India',
            addressRegion:     'Gujarat',
            addressCountry:    'IN',
          },
          contactPoint: {
            '@type':            'ContactPoint',
            telephone:          '+91-79846-26447',
            contactType:        'customer service',
            areaServed:         'IN',
            availableLanguage:  ['en', 'hi', 'gu'],
          },
          sameAs: [
            'https://www.instagram.com/shivnoveltynx',
            'https://www.facebook.com/shivnoveltynx',
            'https://www.youtube.com/@shivnoveltynx',
            'https://in.pinterest.com/shivnoveltynx',
          ],
          email:         'support@shivnoveltynx.in',
          priceRange:    '₹₹',
          currenciesAccepted: 'INR',
          paymentAccepted:    'Cash, Credit Card, Debit Card, UPI',
          openingHours:       'Mo-Sa 10:00-19:00',
        },
        {
          '@type':       'WebSite',
          '@id':         `${SITE}/#website`,
          url:           `${SITE}/`,
          name:          'SHIV NOVELTY NX',
          description:   'Shop Smart. Live Better. — Beauty, Jewellery, Hair Accessories, Daily Essentials & More',
          publisher:     { '@id': `${SITE}/#organization` },
          inLanguage:    'en-IN',
          potentialAction: {
            '@type':     'SearchAction',
            target: {
              '@type':   'EntryPoint',
              urlTemplate: `${SITE}/shop?search={search_term_string}`,
            },
            'query-input': 'required name=search_term_string',
          },
        },
      ],
    };
    let el = document.head.querySelector('#src-org-schema');
    if (!el) {
      el = document.createElement('script');
      el.type = 'application/ld+json';
      el.id   = 'src-org-schema';
      document.head.appendChild(el);
    }
    el.textContent = JSON.stringify(orgSchema);
  }, []);

  return (
    <AuthProvider>
      <SiteSettingsProvider>
      <BrowserRouter>
        <SeoManager />
        <ScrollToTop />
        <PushPrompt />
        <Suspense fallback={<Loader />}>
          <Routes>
            {/* Admin  no navbar/footer */}
            <Route path="/admin/*" element={
              <ProtectedRoute roles={['admin','super_admin','business_owner','store_admin','store_manager','inventory_manager','cashier','warehouse_manager','accountant','auditor','employee']}>
                <AdminDashboard />
              </ProtectedRoute>
            } />

            {/* Influencer portal — no navbar/footer */}
            <Route path="/influencer/*" element={
              <ProtectedRoute roles={['influencer']}>
                <InfluencerDashboard />
              </ProtectedRoute>
            } />

            {/* Public order tracking — standalone, no navbar/footer, NO login required */}
            <Route path="/order-track/:token" element={<PublicOrderTracking />} />
            
            {/* Public invoice viewer — QR code access, no login required */}
            <Route path="/invoice/:token" element={<InvoiceViewer />} />
            <Route path="/verify-invoice/:token" element={<InvoiceVerify />} />

            {/* Public / Staff ID card verification — QR scan access */}
            <Route path="/verify/:token" element={<PublicIdVerify />} />

            {/* Dedicated Multi-Monitor Touch Customer Facing Display (HDMI / USB / Extended Monitor) */}
            <Route path="/pos/customer-display" element={<PosCustomerDisplay />} />

            {/* Private token-based customer document upload — standalone, isolated, NO navbar/footer */}
            <Route path="/upload/:token" element={<PrivateFileUpload />} />

            {/* Public + user routes with layout */}
            <Route path="/*" element={
              <Layout>
                <Routes>
                  <Route path="/" element={<Home />} />
                  <Route path="/shop" element={<Shop />} />
                  <Route path="/product/:id" element={<ProductDetail />} />
                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<Register />} />
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                  <Route path="/reset-password" element={<ResetPassword />} />
                  <Route path="/recover-account" element={<RecoveryKeyLogin />} />
                  <Route path="/cart" element={<ProtectedRoute><Cart /></ProtectedRoute>} />
                  <Route path="/checkout" element={<ProtectedRoute><Checkout /></ProtectedRoute>} />
                  <Route path="/order-success" element={<ProtectedRoute><OrderSuccess /></ProtectedRoute>} />
                  <Route path="/order-failed" element={<ProtectedRoute><OrderFailed /></ProtectedRoute>} />
                  <Route path="/order-expired" element={<ProtectedRoute><OrderExpired /></ProtectedRoute>} />
                  <Route path="/order-cancelled" element={<ProtectedRoute><OrderCancelled /></ProtectedRoute>} />
                  <Route path="/order-suspicious" element={<ProtectedRoute><OrderSuspicious /></ProtectedRoute>} />
                  <Route path="/orders" element={<ProtectedRoute><Orders /></ProtectedRoute>} />
                  <Route path="/wishlist" element={<ProtectedRoute><Wishlist /></ProtectedRoute>} />
                  <Route path="/profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
                  <Route path="/contact" element={<Contact />} />
                  <Route path="/track-query" element={<TrackQuery />} />
                  <Route path="/track-order/:id" element={<ProtectedRoute><TrackOrder /></ProtectedRoute>} />
                  <Route path="/privacy" element={<PrivacyPolicy />} />
                  <Route path="/terms" element={<TermsConditions />} />
                  <Route path="/refund" element={<RefundPolicy />} />
                  <Route path="/return-policy" element={<ReturnPolicy />} />
                  <Route path="/shipping" element={<ShippingPolicy />} />
                  <Route path="/cancellation" element={<CancellationPolicy />} />
                  <Route path="/cookies" element={<CookiesPolicy />} />
                  <Route path="/disclaimer" element={<DisclaimerPolicy />} />
                  <Route path="/legal" element={<LegalNotice />} />
                  <Route path="/my-billing" element={<MyBilling />} />
                  <Route path="/my-billing/lookup" element={<DigitalInvoice />} />
                  <Route path="/my-billing/scan" element={<ScanQR />} />
                  <Route path="/my-billing/invoice/:token" element={<DigitalInvoice />} />
                  <Route path="/my-billing/help" element={<BillingHelp />} />
                  <Route path="/inf/r/:refCode" element={<Home />} />
                  <Route path="*" element={<Home />} />
                </Routes>
                <ChatBot />
              </Layout>
            } />
          </Routes>
        </Suspense>

        <Toaster
          position="top-right"
          toastOptions={{
            style: { borderRadius: '2px', background: '#faf9f7', color: '#1a1a18', border: '1px solid #e6e0d8', fontSize: '13px', letterSpacing: '0.02em', fontFamily: "'Inter', sans-serif" },
            success: { iconTheme: { primary: '#c9a96e', secondary: '#1a1a18' } },
            error:   { iconTheme: { primary: '#78281f', secondary: '#faf9f7' } },
          }}
        />
      </BrowserRouter>
      </SiteSettingsProvider>
    </AuthProvider>
  );
}
