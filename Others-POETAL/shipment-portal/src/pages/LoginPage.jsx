import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { apiService } from '../services/api.service';
import toast from 'react-hot-toast';
import { Package, Truck, Lock, Mail, Eye, EyeOff, ShieldCheck, Sparkles, X } from 'lucide-react';

const LoginPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated } = useAuth();

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotModal, setShowForgotModal] = useState(false);

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated) {
      const from = location.state?.from?.pathname || '/dashboard';
      navigate(from, { replace: true });
    }
  }, [isAuthenticated, navigate, location]);

  // SSO bridge: token passed from the main NOREN admin via URL hash (#auth=...)
  useEffect(() => {
    const hash = window.location.hash || '';
    const match = hash.match(/auth=([A-Za-z0-9._-]+)/);
    if (match) {
      const token = match[1];
      window.history.replaceState(null, '', window.location.pathname);
      localStorage.setItem('token', token);
      apiService.setAuthToken(token);
      apiService.get('/api/auth/me').then(({ data, error }) => {
        if (data && !error) {
          const userData = data.user || data;
          localStorage.setItem('user', JSON.stringify(userData));
          window.location.href = '/dashboard';
        } else {
          localStorage.removeItem('token');
          apiService.clearAuthToken();
          toast.error('Session bridge failed. Please sign in.');
        }
      });
    }
  }, []);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.email || !formData.password) {
      toast.error('Please fill in all fields');
      return;
    }

    setLoading(true);

    try {
      const result = await login(formData.email, formData.password);

      if (result.success) {
        toast.success('Login successful!');
        const from = location.state?.from?.pathname || '/dashboard';
        navigate(from, { replace: true });
      } else {
        toast.error(result.error || 'Invalid email or password');
      }
    } catch (error) {
      toast.error('An error occurred. Please try again.');
      console.error('Login error:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-card border border-[#e8eaee] p-7 sm:p-8">
          {/* Logo & Branding */}
          <div className="text-center mb-7">
            <div className="inline-flex items-center justify-center w-14 h-14 bg-[#121316] rounded-2xl mb-4 shadow-sm">
              <Package className="w-7 h-7 text-white" />
            </div>
            <h1 className="text-2xl font-extrabold text-zinc-950 tracking-tight">
              Shri Ram Clothings Shipment Portal
            </h1>
            <p className="text-gray-500 text-xs mt-1">
              Enterprise Logistics &amp; Fulfillment Management
            </p>
          </div>

          {/* Login Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="form-group mb-0">
              <label htmlFor="email" className="form-label">
                Email Address
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  id="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  className="form-input pl-10"
                  placeholder="your.email@shriramclothings.in"
                  autoComplete="email"
                  disabled={loading}
                  required
                />
              </div>
            </div>

            <div className="form-group mb-0">
              <label htmlFor="password" className="form-label">
                Password
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  className="form-input pl-10 pr-10"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  disabled={loading}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-zinc-700"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" className="form-checkbox" />
                <span className="text-gray-600">Remember me</span>
              </label>
              <button
                type="button"
                onClick={() => setShowForgotModal(true)}
                className="text-zinc-900 hover:underline font-medium"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary w-full py-2.5 mt-2"
            >
              {loading ? (
                <div className="flex items-center justify-center gap-2">
                  <div className="spinner border-white/30 border-t-white w-4 h-4"></div>
                  <span>Signing in...</span>
                </div>
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-200"></div>
            </div>
            <div className="relative flex justify-center text-[11px]">
              <span className="px-3 bg-white text-gray-400 uppercase tracking-wider font-medium">
                Staff Portal Access
              </span>
            </div>
          </div>

          {/* Features */}
          <div className="grid grid-cols-2 gap-2.5 text-xs text-zinc-600">
            <div className="flex items-center gap-2 bg-[#f7f8fa] px-3 py-2 rounded-xl">
              <Truck className="w-3.5 h-3.5 text-zinc-800" />
              <span>Multi-Courier</span>
            </div>
            <div className="flex items-center gap-2 bg-[#f7f8fa] px-3 py-2 rounded-xl">
              <Package className="w-3.5 h-3.5 text-zinc-800" />
              <span>Live Tracking</span>
            </div>
            <div className="flex items-center gap-2 bg-[#f7f8fa] px-3 py-2 rounded-xl">
              <ShieldCheck className="w-3.5 h-3.5 text-zinc-800" />
              <span>Role Access</span>
            </div>
            <div className="flex items-center gap-2 bg-[#f7f8fa] px-3 py-2 rounded-xl">
              <Sparkles className="w-3.5 h-3.5 text-zinc-800" />
              <span>AI Assistant</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-5 text-center text-xs text-gray-500">
          <p>© {new Date().getFullYear()} Shri Ram Clothings. All rights reserved.</p>
          <p className="mt-1">
            Need help?{' '}
            <a href="mailto:support@shriramclothings.in" className="text-zinc-900 font-medium hover:underline">
              support@shriramclothings.in
            </a>
          </p>
        </div>
      </div>

      {/* Forgot Password Modal */}
      {showForgotModal && (
        <div className="modal">
          <div className="modal-backdrop" onClick={() => setShowForgotModal(false)} />
          <div className="modal-content max-w-sm m-4">
            <div className="card-header flex items-center justify-between">
              <h3 className="font-semibold text-sm">Password Reset</h3>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-zinc-800 hover:bg-gray-100"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="card-body text-sm text-zinc-600 space-y-3">
              <p>
                Staff passwords are managed centrally by your Shri Ram Clothings Super Administrator.
              </p>
              <p className="text-xs text-gray-500">
                Contact your administrator or email{' '}
                <a href="mailto:support@shriramclothings.in" className="text-zinc-900 font-medium underline">
                  support@shriramclothings.in
                </a>{' '}
                to reset your staff credentials.
              </p>
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="btn btn-primary btn-sm"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default LoginPage;
