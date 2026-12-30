import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, Truck, RotateCcw, Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import SeoHead from '../components/SeoHead';

function AuthShell({ title, subtitle, children }) {
  const { config } = useTenant();
  return (
    <main className="snnx-container py-8 md:py-14">
      <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] rounded-2xl border border-[#E8E4EE] overflow-hidden bg-white shadow-[0_10px_36px_rgba(20,18,24,0.06)]">
        {/* Left Brand Editorial Panel */}
        <div className="hidden lg:flex flex-col justify-between p-10 xl:p-12 bg-[#2D0A4E] text-white relative overflow-hidden">
          <img
            src="/images/hero-beauty.jpg"
            alt=""
            className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity"
          />
          <div className="relative z-10">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-amber-300">
              <Sparkles className="w-3.5 h-3.5" /> {config.brandName}
            </span>
            <h2 className="text-3xl xl:text-4xl font-extrabold leading-tight mt-4">
              {config.tagline}
            </h2>
            <p className="text-sm text-white/75 mt-3 max-w-md leading-relaxed">
              Manage your orders, track deliveries in real time, save wishlist favorites, and enjoy faster checkout across every device.
            </p>
          </div>
          <div className="relative z-10 space-y-3 text-xs text-white/85 pt-10">
            <div className="flex items-center gap-2.5"><Truck className="w-4 h-4 text-amber-300" /> Free pan-India shipping above ₹{config.freeShippingThreshold}</div>
            <div className="flex items-center gap-2.5"><RotateCcw className="w-4 h-4 text-amber-300" /> Hassle-free 7-day returns &amp; replacements</div>
            <div className="flex items-center gap-2.5"><ShieldCheck className="w-4 h-4 text-amber-300" /> Encrypted accounts &amp; secure payments</div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="p-6 sm:p-10 xl:p-12 flex flex-col justify-center">
          <div className="max-w-md w-full mx-auto">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#141218] tracking-[-0.02em]">{title}</h1>
            <p className="text-xs sm:text-sm text-[#665F73] mt-1 mb-6">{subtitle}</p>
            {children}
          </div>
        </div>
      </div>
    </main>
  );
}

export function Login() {
  const { login } = useAuth();
  const { config } = useTenant();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await login(form.email, form.password);
      toast.success(`Welcome back to ${config.shortName}!`);
      navigate('/');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invalid email or password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Sign In" subtitle={`Welcome back to ${config.shortName}. Enter your details to continue.`}>
      <SeoHead title="Sign In" />
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-bold text-[#141218] mb-1.5">Email Address</label>
          <input required type="email" placeholder="you@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="snnx-input" />
        </div>
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-bold text-[#141218]">Password</label>
            <Link to="/forgot-password" className="text-xs font-semibold text-[#7A1442] hover:underline">Forgot password?</Link>
          </div>
          <input required type="password" placeholder="Enter your password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="snnx-input" />
        </div>
        <button type="submit" disabled={loading} className="snnx-btn-primary w-full h-11 !text-sm">
          {loading ? 'Signing in...' : 'Sign In'}
        </button>
        <p className="text-xs text-center text-[#665F73] pt-2">
          New to {config.shortName}? <Link to="/register" className="text-[#2D0A4E] font-bold hover:underline">Create an account</Link>
        </p>
      </form>
    </AuthShell>
  );
}

export function Register() {
  const { register } = useAuth();
  const { config } = useTenant();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await register(form);
      toast.success(`Welcome to ${config.shortName}!`);
      navigate('/');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Create Account" subtitle={`Join ${config.shortName} for fast checkout, order tracking & exclusive offers.`}>
      <SeoHead title="Create Account" />
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div>
          <label className="block text-xs font-bold text-[#141218] mb-1">Full Name</label>
          <input required placeholder="Enter your full name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="snnx-input" />
        </div>
        <div>
          <label className="block text-xs font-bold text-[#141218] mb-1">Email Address</label>
          <input required type="email" placeholder="you@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="snnx-input" />
        </div>
        <div>
          <label className="block text-xs font-bold text-[#141218] mb-1">Mobile Number</label>
          <input placeholder="+91 98765 43210" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="snnx-input" />
        </div>
        <div>
          <label className="block text-xs font-bold text-[#141218] mb-1">Password</label>
          <input required type="password" minLength={6} placeholder="Minimum 6 characters" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="snnx-input" />
        </div>
        <button type="submit" disabled={loading} className="snnx-btn-primary w-full h-11 !text-sm">
          {loading ? 'Creating Account...' : 'Create Account'}
        </button>
        <p className="text-xs text-center text-[#665F73] pt-2">
          Already have an account? <Link to="/login" className="text-[#2D0A4E] font-bold hover:underline">Sign In</Link>
        </p>
      </form>
    </AuthShell>
  );
}
