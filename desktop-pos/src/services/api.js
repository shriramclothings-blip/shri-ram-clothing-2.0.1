import axios from 'axios';
import { vault } from './vault';

export const DEFAULT_CLOUD_BACKEND = 'https://shri-ram-clothing-2-0-1.onrender.com';
export const DEFAULT_LOCAL_BACKEND = 'http://localhost:5000';

let runtimeBaseUrl = DEFAULT_LOCAL_BACKEND;
let runtimeToken = null;
let runtimeDeviceCreds = null;
let onUnauthorizedCb = null;
let onDeviceBlockedCb = null;

export function setApiBaseUrl(url) {
  runtimeBaseUrl = String(url || DEFAULT_LOCAL_BACKEND).replace(/\/+$/, '');
  api.defaults.baseURL = `${runtimeBaseUrl}/api`;
}

export function getApiBaseUrl() {
  return runtimeBaseUrl;
}

export function setAuthToken(token) {
  runtimeToken = token || null;
}

export function setDeviceCredentials(creds) {
  runtimeDeviceCreds = creds || null;
}

export function getDeviceCredentials() {
  return runtimeDeviceCreds;
}

export function setUnauthorizedHandler(fn) {
  onUnauthorizedCb = fn;
}

export function setDeviceBlockedHandler(fn) {
  onDeviceBlockedCb = fn;
}

export async function initApiFromVault() {
  const settings = await vault.get('pos_settings', {});
  const auth = await vault.get('pos_auth', null);
  const dev = await vault.get('pos_device_identity', null);
  if (settings?.backendUrl) {
    setApiBaseUrl(settings.backendUrl);
  } else {
    const info = window.posDesktop ? await window.posDesktop.getAppInfo() : { isPackaged: false };
    setApiBaseUrl(info?.isPackaged ? DEFAULT_CLOUD_BACKEND : DEFAULT_LOCAL_BACKEND);
  }
  if (auth?.token) {
    setAuthToken(auth.token);
  }
  if (dev?.installation_id) {
    setDeviceCredentials(dev);
  }
  return { baseUrl: runtimeBaseUrl, auth, settings, device: dev };
}

export const api = axios.create({
  baseURL: `${DEFAULT_LOCAL_BACKEND}/api`,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  if (runtimeToken) {
    config.headers.Authorization = `Bearer ${runtimeToken}`;
  }
  if (runtimeDeviceCreds?.installation_id) {
    config.headers['X-POS-Installation-Id'] = runtimeDeviceCreds.installation_id;
  }
  if (runtimeDeviceCreds?.device_code) {
    config.headers['X-POS-Device-Code'] = runtimeDeviceCreds.device_code;
  }
  if (runtimeDeviceCreds?.device_key) {
    config.headers['X-POS-Device-Key'] = runtimeDeviceCreds.device_key;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err?.response?.status;
    const code = err?.response?.data?.code;
    if (status === 401 && !code && onUnauthorizedCb) {
      onUnauthorizedCb();
    }
    if (
      (status === 403 || status === 401) &&
      ['DEVICE_REVOKED', 'DEVICE_SUSPENDED', 'DEVICE_REJECTED', 'DEVICE_PENDING_APPROVAL', 'DEVICE_CREDENTIAL_INVALID'].includes(code) &&
      onDeviceBlockedCb
    ) {
      onDeviceBlockedCb({ code, message: err?.response?.data?.message, data: err?.response?.data });
    }
    if (window.posDesktop && status >= 500) {
      window.posDesktop.writeLog('error', `API ${status} on ${err.config?.url}`, {
        message: err.response?.data?.message || err.message,
      });
    }
    return Promise.reject(err);
  }
);

export function resolveImageUrl(url) {
  if (!url) return './logo.png';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:') || url.startsWith('./')) {
    return url;
  }
  return `${runtimeBaseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
}

export function formatINR(num) {
  const n = Number(num || 0);
  return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}
