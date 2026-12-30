import api from '../api/client';

export const TenantService = {
  getConfig: () => api.get('/tenant/config').then((r) => r.data),
  updateConfig: (payload) => api.put('/tenant/config', payload).then((r) => r.data),
  getAttributeTemplates: () => api.get('/tenant/attribute-templates').then((r) => r.data),
};

export const CatalogService = {
  getCategories: () => api.get('/products/categories').then((r) => r.data),
  getProducts: (params = {}) => api.get('/products', { params }).then((r) => r.data),
  getProduct: (id) => api.get(`/products/${id}`).then((r) => r.data),
  getReviews: (id, params = {}) => api.get(`/products/${id}/reviews`, { params }).then((r) => r.data),
  addReview: (id, formData) =>
    api.post(`/products/${id}/reviews`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }).then((r) => r.data),
  getBanners: () => api.get('/homepage/banners').then((r) => r.data),
  getMidBanners: () => api.get('/homepage/mid-banners').then((r) => r.data),
  getSettings: () => api.get('/homepage/settings').then((r) => r.data),
};

export const AuthService = {
  login: (email, password) => api.post('/auth/login', { email, password }).then((r) => r.data),
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data),
  me: () => api.get('/auth/me').then((r) => r.data),
  logout: () => api.post('/auth/logout').then((r) => r.data),
  updateProfile: (payload) => api.put('/auth/profile', payload).then((r) => r.data),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }).then((r) => r.data),
};

export const CartService = {
  getCart: () => api.get('/cart').then((r) => r.data),
  addItem: (payload) => api.post('/cart', payload).then((r) => r.data),
  updateItem: (id, quantity) => api.put(`/cart/${id}`, { quantity }).then((r) => r.data),
  removeItem: (id) => api.delete(`/cart/${id}`).then((r) => r.data),
  clear: () => api.delete('/cart/clear').then((r) => r.data),
};

export const UserService = {
  getWishlist: () => api.get('/users/wishlist').then((r) => r.data),
  toggleWishlist: (product_id) => api.post('/users/wishlist', { product_id }).then((r) => r.data),
  getAddresses: () => api.get('/users/addresses').then((r) => r.data),
  addAddress: (payload) => api.post('/users/addresses', payload).then((r) => r.data),
  updateAddress: (id, payload) => api.put(`/users/addresses/${id}`, payload).then((r) => r.data),
  deleteAddress: (id) => api.delete(`/users/addresses/${id}`).then((r) => r.data),
  getNotifications: () => api.get('/users/notifications').then((r) => r.data),
  markAllRead: () => api.put('/users/notifications/read').then((r) => r.data),
};

export const OrderService = {
  placeOrder: (payload) => api.post('/orders', payload).then((r) => r.data),
  initiatePaytm: (payload) => api.post('/orders/paytm/initiate', payload).then((r) => r.data),
  getMyOrders: () => api.get('/orders/my').then((r) => r.data),
  getOrder: (id) => api.get(`/orders/${id}`).then((r) => r.data),
  validateCoupon: (code, cart_total) => api.post('/orders/coupon/validate', { code, cart_total }).then((r) => r.data),
  trackPublic: (token) => api.get(`/track/${token}`).then((r) => r.data),
};

export const ChatbotService = {
  sendMessage: (message, conversation_history = []) =>
    api.post('/chatbot/chat', { message, conversation_history }).then((r) => r.data),
  getSuggestions: () => api.get('/chatbot/suggestions').then((r) => r.data),
};

export const AdminService = {
  getStats: () => api.get('/admin/stats').then((r) => r.data),
  getAnalytics: (period = '30d') => api.get('/admin/analytics', { params: { period } }).then((r) => r.data),
  getProducts: (params = {}) => api.get('/admin/products', { params }).then((r) => r.data),
  createProduct: (formData) =>
    api.post('/products', formData, { headers: { 'Content-Type': 'multipart/form-data' } }).then((r) => r.data),
  updateProduct: (id, formData) =>
    api.put(`/admin/products/${id}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }).then((r) => r.data),
  deleteProduct: (id) => api.delete(`/admin/products/${id}`).then((r) => r.data),
  getOrders: (params = {}) => api.get('/admin/orders', { params }).then((r) => r.data),
  updateOrderStatus: (id, status, rejection_reason) =>
    api.put(`/admin/orders/${id}/status`, { status, rejection_reason }).then((r) => r.data),
  getUsers: (params = {}) => api.get('/admin/users', { params }).then((r) => r.data),
  toggleBanUser: (id) => api.put(`/admin/users/${id}/ban`).then((r) => r.data),
  getCategories: () => api.get('/admin/categories').then((r) => r.data),
  createCategory: (payload) => api.post('/admin/categories', payload).then((r) => r.data),
  updateCategory: (id, payload) => api.put(`/admin/categories/${id}`, payload).then((r) => r.data),
  deleteCategory: (id) => api.delete(`/admin/categories/${id}`).then((r) => r.data),
  addProductImages: (productId, formData) =>
    api.post(`/products/${productId}/images`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }).then((r) => r.data),
  deleteProductImage: (productId, imageId) => api.delete(`/products/${productId}/images/${imageId}`).then((r) => r.data),
  setPrimaryImage: (productId, imageId) => api.put(`/products/${productId}/images/${imageId}/primary`, { scope: 'global' }).then((r) => r.data),
  getAdminReviews: (params = {}) => api.get('/products/admin/reviews', { params }).then((r) => r.data),
  getReviewStats: () => api.get('/products/admin/reviews/stats').then((r) => r.data),
  updateReview: (reviewId, payload) => api.put(`/products/admin/reviews/${reviewId}`, payload).then((r) => r.data),
  deleteReview: (reviewId) => api.delete(`/products/admin/reviews/${reviewId}`).then((r) => r.data),
  getCoupons: () => api.get('/admin/coupons').then((r) => r.data),
  createCoupon: (payload) => api.post('/admin/coupons', payload).then((r) => r.data),
  toggleCoupon: (id) => api.put(`/admin/coupons/${id}/toggle`).then((r) => r.data),
  deleteCoupon: (id) => api.delete(`/admin/coupons/${id}`).then((r) => r.data),
  getBanners: () => api.get('/homepage/admin/banners').then((r) => r.data),
  createBanner: (formData) =>
    api.post('/homepage/admin/banners', formData, { headers: { 'Content-Type': 'multipart/form-data' } }).then((r) => r.data),
  updateBanner: (id, formData) =>
    api.put(`/homepage/admin/banners/${id}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }).then((r) => r.data),
  deleteBanner: (id) => api.delete(`/homepage/admin/banners/${id}`).then((r) => r.data),
  getUserDetail: (id) => api.get(`/admin/users/${id}`).then((r) => r.data),
  getLogs: () => api.get('/admin/logs').then((r) => r.data),
  getSiteSettings: () => api.get('/homepage/admin/settings').then((r) => r.data),
  updateSiteSettings: (payload) => api.put('/homepage/admin/settings', payload).then((r) => r.data),
};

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
