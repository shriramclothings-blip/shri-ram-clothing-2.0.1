import api from '../utils/api';

async function triggerBlobDownload(promise, filename) {
  const res = await promise;
  const blob = new Blob([res.data], { type: res.headers?.['content-type'] || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const OrderDocsService = {
  verifyPublic: (token) => api.get(`/order-docs/verify/${token}`).then((r) => r.data),
  getDashboard: (params = {}) => api.get('/order-docs/dashboard', { params }).then((r) => r.data),
  getOrders: (params = {}) => api.get('/order-docs/orders', { params }).then((r) => r.data),
  getOrderDetail: (id) => api.get(`/order-docs/orders/${id}`).then((r) => r.data),
  generateDoc: (orderId, payload) => api.post(`/order-docs/orders/${orderId}/generate`, payload).then((r) => r.data),
  cancelDoc: (docId, reason) => api.post(`/order-docs/documents/${docId}/cancel`, { reason }).then((r) => r.data),
  downloadPdf: (docId, filename = 'document.pdf', size = 'a4') =>
    triggerBlobDownload(api.get(`/order-docs/documents/${docId}/pdf`, { params: { size }, responseType: 'blob' }), filename),
  fetchBarcodeUrl: async (docId) => {
    const res = await api.get(`/order-docs/documents/${docId}/barcode`, { responseType: 'blob' });
    return URL.createObjectURL(res.data);
  },
  fetchQrUrl: async (docId) => {
    const res = await api.get(`/order-docs/documents/${docId}/qr`, { responseType: 'blob' });
    return URL.createObjectURL(res.data);
  },
  scanLookup: (code) => api.get(`/order-docs/scan/${encodeURIComponent(code)}`).then((r) => r.data),
  updateStage: (orderId, payload) => api.post(`/order-docs/orders/${orderId}/stage`, payload).then((r) => r.data),
  notifyInvoice: (orderId) => api.post(`/order-docs/orders/${orderId}/notify`).then((r) => r.data),
  bulkGenerate: (order_ids, doc_type = 'invoice') =>
    api.post('/order-docs/bulk/generate', { order_ids, doc_type }).then((r) => r.data),
  bulkStage: (order_ids, to_stage) =>
    api.post('/order-docs/bulk/stage', { order_ids, to_stage }).then((r) => r.data),
  bulkDownloadZip: (order_ids, doc_type = 'invoice') =>
    triggerBlobDownload(
      api.post('/order-docs/bulk/zip', { order_ids, doc_type }, { responseType: 'blob' }),
      `${doc_type}_bundle_${Date.now()}.zip`
    ),
  getReturns: () => api.get('/order-docs/returns').then((r) => r.data),
  createReturn: (orderId, payload) => api.post(`/order-docs/orders/${orderId}/returns`, payload).then((r) => r.data),
  updateReturn: (returnId, payload) => api.patch(`/order-docs/returns/${returnId}`, payload).then((r) => r.data),
  getSettings: () => api.get('/order-docs/settings').then((r) => r.data),
  saveSettings: (payload) => api.put('/order-docs/settings', payload).then((r) => r.data),
  getReport: (params = {}) => api.get('/order-docs/reports', { params }).then((r) => r.data),
  downloadReport: (type, format = 'xlsx', params = {}) =>
    triggerBlobDownload(
      api.get('/order-docs/reports', { params: { type, format, ...params }, responseType: 'blob' }),
      `report_${type}_${Date.now()}.${format}`
    ),
  getAuditLogs: (limit = 100) => api.get('/order-docs/audit-logs', { params: { limit } }).then((r) => r.data),
};
