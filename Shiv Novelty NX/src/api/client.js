import axios from 'axios';
import { TENANT_CONFIG } from '../configuration/tenantConfig';

export const TOKEN_KEY = `${TENANT_CONFIG.storagePrefix}token`;
export const USER_KEY = `${TENANT_CONFIG.storagePrefix}user`;

const api = axios.create({
  baseURL: TENANT_CONFIG.apiUrl,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    'X-Tenant-Key': TENANT_CONFIG.tenantKey,
  },
});

// Always attach tenant key & tenant-isolated auth token
api.interceptors.request.use((config) => {
  config.headers['X-Tenant-Key'] = TENANT_CONFIG.tenantKey;
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Clear only Shiv Novelty NX local session on 401/403 cross-tenant mismatch
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status;
    if (status === 401 && localStorage.getItem(TOKEN_KEY)) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      window.dispatchEvent(new CustomEvent('snnx:auth-cleared'));
    }
    return Promise.reject(err);
  }
);

export function formatINR(value) {
  const num = Number(value || 0);
  return `₹${Math.round(num).toLocaleString('en-IN')}`;
}

export function getFinalPrice(product) {
  const base = Number(product?.price || 0);
  const disc = Number(product?.discount_percent || 0);
  if (disc > 0) return Math.round(base * (1 - disc / 100));
  return Math.round(base);
}

export function resolveImageUrl(raw, fallback = '/images/promo-essentials.png') {
  if (!raw) return fallback;
  const s = String(raw).trim();
  if (/^https?:\/\//i.test(s) || s.startsWith('/')) return s;
  return `/${s}`;
}

export default api;
