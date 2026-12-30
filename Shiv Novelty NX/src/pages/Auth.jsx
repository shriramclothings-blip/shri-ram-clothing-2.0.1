import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../context/AuthContext';
import { useTenant } from '../context/TenantContext';
import SeoHead from '../components/SeoHead';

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
      toast.error(err.response?.data?.message || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="snnx-container py-14 flex justify-center">
      <SeoHead title="Sign In" />
      <form onSubmit={handleSubmit} className="w-full max-w-md bg-white border border-[#ECE9F0] rounded-2xl p-7 shadow-sm space-y-4">
        <div className="text-center mb-2">
          <h1 className="text-2xl font-extrabold text-[#16131A]">Sign In</h1>
          <p className="text-xs text-[#6B6478] mt-1">Access your {config.shortName} account</p>
        </div>
        <input required type="email" placeholder="Email Address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full h-11 px-4 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
        <input required type="password" placeholder="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full h-11 px-4 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
        <button type="submit" disabled={loading} className="w-full h-11 rounded-full bg-[#2D0A4E] hover:bg-[#3E1268] text-white text-sm font-bold cursor-pointer disabled:opacity-50">
          {loading ? 'Signing in...' : 'Sign In'}
        </button>
        <div className="flex items-center justify-between text-xs text-[#6B6478]">
          <Link to="/forgot-password" className="hover:text-[#2D0A4E] font-medium">Forgot password?</Link>
          <Link to="/register" className="text-[#2D0A4E] font-bold hover:underline">Create Account</Link>
        </div>
      </form>
    </main>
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
      toast.success(`Account created at ${config.shortName}!`);
      navigate('/');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="snnx-container py-14 flex justify-center">
      <SeoHead title="Create Account" />
      <form onSubmit={handleSubmit} className="w-full max-w-md bg-white border border-[#ECE9F0] rounded-2xl p-7 shadow-sm space-y-4">
        <div className="text-center mb-2">
          <h1 className="text-2xl font-extrabold text-[#16131A]">Create Account</h1>
          <p className="text-xs text-[#6B6478] mt-1">Join {config.shortName} — fast checkout &amp; order tracking</p>
        </div>
        <input required placeholder="Full Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full h-11 px-4 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
        <input required type="email" placeholder="Email Address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full h-11 px-4 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
        <input placeholder="Phone Number" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full h-11 px-4 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
        <input required type="password" minLength={6} placeholder="Password (min 6 characters)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="w-full h-11 px-4 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
        <button type="submit" disabled={loading} className="w-full h-11 rounded-full bg-[#2D0A4E] hover:bg-[#3E1268] text-white text-sm font-bold cursor-pointer disabled:opacity-50">
          {loading ? 'Creating...' : 'Create Account'}
        </button>
        <p className="text-xs text-center text-[#6B6478]">
          Already have an account? <Link to="/login" className="text-[#2D0A4E] font-bold hover:underline">Sign In</Link>
        </p>
      </form>
    </main>
  );
}
