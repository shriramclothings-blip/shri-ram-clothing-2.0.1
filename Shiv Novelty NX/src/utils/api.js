import axios from 'axios';

const TOKEN_KEY = 'snnx_token';
const TENANT_KEY = import.meta.env.VITE_TENANT_KEY || 'shiv_novelty_nx';

// LOCKED CENTRALIZED MULTI-TENANT BACKEND URL
const PRODUCTION_API_URL = 'https://shri-ram-clothing-2-0-1.onrender.com/api';

const baseURL = import.meta.env.MODE === 'production'
  ? PRODUCTION_API_URL
  : (import.meta.env.VITE_API_URL || '/api');

const api = axios.create({
  baseURL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    'X-Tenant-Key': TENANT_KEY,
  },
});

// Always attach tenant key, token & isolated referral session
api.interceptors.request.use(config => {
  config.headers['X-Tenant-Key'] = TENANT_KEY;
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  try {
    const reqUrl = String(config.url || '');
    if (/\/(orders|influencer|cart|checkout)/i.test(reqUrl)) {
      const rawInf = localStorage.getItem('snnx_inf_session');
      if (rawInf) {
        const parsed = JSON.parse(rawInf);
        if (parsed?.token && (!parsed.expiresAt || parsed.expiresAt > Date.now())) {
          config.headers['x-inf-session'] = parsed.token;
        } else if (parsed?.expiresAt && parsed.expiresAt <= Date.now()) {
          localStorage.removeItem('snnx_inf_session');
        }
      }
    }
  } catch {}
  return config;
});

// Handle 401 globally — only clear session on authenticated non-auth requests
api.interceptors.response.use(
  res => res,
  err => {
    const status = err.response?.status;
    const reqUrl = String(err.config?.url || '');
    const isAuthSubmit = /\/auth\/(login|register|google|phone-send-otp|phone-verify-otp|forgot-password|verify-otp|reset-password|recover-with-key)/i.test(reqUrl);
    if (status === 401 && !isAuthSubmit && localStorage.getItem(TOKEN_KEY)) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem('snnx_user');
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(err);
  }
);

export const downloadFile = async (url, filename) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    alert('You are not logged in. Please login again.');
    window.location.href = '/login';
    return;
  }
  const res = await api.get(url, { responseType: 'blob' });
  const blob = new Blob([res.data], {
    type: res.headers['content-type'] || 'application/octet-stream',
  });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename || 'export.xlsx';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(link.href);
};

export default api;
