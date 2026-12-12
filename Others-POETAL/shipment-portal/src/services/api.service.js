import axios from 'axios';
import { STORAGE_KEYS } from '../config/constants';

// Uses local backend by default unless overridden via VITE_API_BASE_URL
const BACKEND_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

// Log once at startup so you can see it in the browser console
console.info('[API] Backend URL:', BACKEND_URL);

const apiClient = axios.create({
  baseURL: BACKEND_URL,
  timeout: parseInt(import.meta.env.VITE_API_TIMEOUT) || 30000,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: false,
});

// ── Attach token on every request ─────────────────────────────────────────────
apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
  if (token) config.headers.Authorization = `Bearer ${token}`;

  // Always log the full URL being called (helps debug)
  const fullURL = (config.baseURL || '') + (config.url || '');
  console.debug('[API →]', config.method?.toUpperCase(), fullURL);

  return config;
});

// ── Handle 401 / network errors ───────────────────────────────────────────────
apiClient.interceptors.response.use(
  (res) => {
    console.debug('[API ←]', res.status, res.config.url);
    return res;
  },
  async (error) => {
    const cfg = error.config;

    console.error('[API ✗]', error.response?.status || 'NO_RESPONSE', cfg?.url, error.message);

    // 401 → try refresh once
    if (error.response?.status === 401 && !cfg._retry) {
      cfg._retry = true;
      try {
        const rt = localStorage.getItem('refreshToken');
        if (rt) {
          const r = await axios.post(`${BACKEND_URL}/api/auth/refresh`, { refreshToken: rt });
          const { token } = r.data;
          localStorage.setItem(STORAGE_KEYS.TOKEN, token);
          cfg.headers.Authorization = `Bearer ${token}`;
          return apiClient(cfg);
        }
      } catch {}
      // refresh failed
      localStorage.clear();
      window.location.href = '/login';
    }

    // Attach user-friendly message
    if (!error.response) {
      error.userMessage = `Cannot reach ${BACKEND_URL}. Check your internet connection.`;
    }

    return Promise.reject(error);
  }
);

// ── Service class ─────────────────────────────────────────────────────────────
class ApiService {
  async get(url, params = {}, config = {}) {
    try {
      const res = await apiClient.get(url, { params, ...config });
      return { data: res.data, error: null };
    } catch (e) { return { data: null, error: this._err(e) }; }
  }

  async post(url, data = {}, config = {}) {
    try {
      const res = await apiClient.post(url, data, config);
      return { data: res.data, error: null };
    } catch (e) { return { data: null, error: this._err(e) }; }
  }

  async put(url, data = {}, config = {}) {
    try {
      const res = await apiClient.put(url, data, config);
      return { data: res.data, error: null };
    } catch (e) { return { data: null, error: this._err(e) }; }
  }

  async patch(url, data = {}, config = {}) {
    try {
      const res = await apiClient.patch(url, data, config);
      return { data: res.data, error: null };
    } catch (e) { return { data: null, error: this._err(e) }; }
  }

  async delete(url, config = {}) {
    try {
      const res = await apiClient.delete(url, config);
      return { data: res.data, error: null };
    } catch (e) { return { data: null, error: this._err(e) }; }
  }

  async upload(url, file, fieldName = 'file', extra = {}) {
    try {
      const fd = new FormData();
      fd.append(fieldName, file);
      Object.entries(extra).forEach(([k, v]) => fd.append(k, v));
      const res = await apiClient.post(url, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return { data: res.data, error: null };
    } catch (e) { return { data: null, error: this._err(e) }; }
  }

  async download(url, filename) {
    try {
      const res = await apiClient.get(url, { responseType: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([res.data]));
      link.download = filename;
      link.click();
      return { data: true, error: null };
    } catch (e) { return { data: null, error: this._err(e) }; }
  }

  setAuthToken(token) {
    if (token) {
      localStorage.setItem(STORAGE_KEYS.TOKEN, token);
      apiClient.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    } else {
      localStorage.removeItem(STORAGE_KEYS.TOKEN);
      delete apiClient.defaults.headers.common['Authorization'];
    }
  }

  clearAuthToken() {
    this.setAuthToken(null);
    localStorage.removeItem(STORAGE_KEYS.USER);
    localStorage.removeItem('refreshToken');
  }

  _err(error) {
    if (error.response) {
      return {
        status: error.response.status,
        message: error.response.data?.message || error.response.data?.error || 'Request failed',
        errors: error.response.data?.errors || {},
        data: error.response.data,
      };
    }
    return {
      status: 0,
      message: error.userMessage || error.message || 'Network error',
      errors: {},
    };
  }
}

export const apiService = new ApiService();
export default apiClient;
