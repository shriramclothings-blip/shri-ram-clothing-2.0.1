import { apiService } from './api.service';
import { STORAGE_KEYS } from '../config/constants';

const P = '/api/shipping';
const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';

export const shippingWorkflowService = {
  getDashboard: () => apiService.get(`${P}/dashboard`),
  listOrders: (params = {}) => apiService.get(`${P}/orders`, params),
  getOrderDetail: (id) => apiService.get(`${P}/orders/${id}`),
  verifyOrder: (id, payload) => apiService.post(`${P}/orders/${id}/verify`, payload),
  getPickingList: (id) => apiService.get(`${P}/orders/${id}/picking`),
  scanPickingItem: (id, payload) => apiService.post(`${P}/orders/${id}/picking/scan`, payload),

  listPackages: (params = {}) => apiService.get(`${P}/packages`, params),
  createPackage: (orderId, payload) => apiService.post(`${P}/orders/${orderId}/packages`, payload),
  updatePackage: (pkgId, payload) => apiService.put(`${P}/packages/${pkgId}`, payload),
  dispatchOrder: (orderId, payload) => apiService.post(`${P}/orders/${orderId}/dispatch`, payload),

  listPresets: () => apiService.get(`${P}/presets`),
  listTemplates: () => apiService.get(`${P}/templates`),
  recommendLabelSize: (payload) => apiService.post(`${P}/labels/recommend-size`, payload),
  listLabels: (params = {}) => apiService.get(`${P}/labels`, params),
  generateLabel: (payload) => apiService.post(`${P}/labels/generate`, payload),
  renderLabel: (labelId) => apiService.get(`${P}/labels/${labelId}/render`),

  listPrinters: () => apiService.get(`${P}/printers`),
  listPrintJobs: (params = {}) => apiService.get(`${P}/print-jobs`, params),
  enqueuePrintJob: (payload) => apiService.post(`${P}/print-jobs/enqueue`, payload),
  bulkEnqueuePrintJobs: (payload) => apiService.post(`${P}/print-jobs/bulk-enqueue`, payload),
  retryPrintJob: (jobId) => apiService.post(`${P}/print-jobs/${jobId}/retry`),
  listPrintHistory: (params = {}) => apiService.get(`${P}/print-history`, params),
  getSettings: () => apiService.get(`${P}/settings`),

  async downloadLabelPdf(labelId, filename = 'shipping-label.pdf') {
    const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
    const res = await fetch(`${BASE}${P}/labels/${labelId}/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} downloading PDF`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async downloadBulkPdf(payload, filename = 'SRC-Shipping-Labels-Batch.pdf') {
    const token = localStorage.getItem(STORAGE_KEYS.TOKEN);
    const res = await fetch(`${BASE}${P}/labels/bulk-pdf`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} downloading bulk PDF`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
