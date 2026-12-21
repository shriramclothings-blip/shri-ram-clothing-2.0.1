import axios from 'axios';

const TOKEN_KEY = 'noren_token';

// LOCKED PRODUCTION BACKEND URL - DO NOT MODIFY
const PRODUCTION_API_URL = 'https://shri-ram-clothing-2-0-1.onrender.com/api';

// Force production URL in production mode, no fallbacks
const baseURL = import.meta.env.MODE === 'production' 
  ? PRODUCTION_API_URL 
  : (import.meta.env.VITE_API_URL || '/api');

const api = axios.create({
  baseURL,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

// Log the API URL on initialization (for debugging)
console.log('API Base URL:', baseURL);
console.log('Environment Mode:', import.meta.env.MODE);

// Attach token & active 30-day influencer referral session to relevant attribution/order requests
api.interceptors.request.use(config => {
  const token = localStorage.getItem(TOKEN_KEY) || localStorage.getItem('src_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  try {
    const reqUrl = String(config.url || '');
    if (/\/(orders|influencer|cart|checkout)/i.test(reqUrl)) {
      const rawInf = localStorage.getItem('src_inf_session');
      if (rawInf) {
        const parsed = JSON.parse(rawInf);
        if (parsed?.token && (!parsed.expiresAt || parsed.expiresAt > Date.now())) {
          config.headers['x-inf-session'] = parsed.token;
        } else if (parsed?.expiresAt && parsed.expiresAt <= Date.now()) {
          localStorage.removeItem('src_inf_session');
        }
      }
    }
  } catch {}
  return config;
});

// Handle 401 globally — token expired or invalid
api.interceptors.response.use(
  res => res,
  err => {
    if (err.response?.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem('noren_user');
      localStorage.removeItem('src_token');
      localStorage.removeItem('src_user');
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
