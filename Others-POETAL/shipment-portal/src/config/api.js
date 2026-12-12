// ═══════════════════════════════════════════════════════════════════════════════
// API CONFIGURATION
// ═══════════════════════════════════════════════════════════════════════════════

export const API_CONFIG = {
  BASE_URL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000',
  TIMEOUT: parseInt(import.meta.env.VITE_API_TIMEOUT) || 30000,
  
  // API Endpoints
  ENDPOINTS: {
    // Authentication
    AUTH: {
      LOGIN: '/api/auth/login',
      LOGOUT: '/api/auth/logout',
      REFRESH: '/api/auth/refresh',
      ME: '/api/auth/me',
      GOOGLE: '/api/auth/google',
    },
    
    // Orders
    ORDERS: {
      LIST: '/api/orders',
      DETAIL: (id) => `/api/orders/${id}`,
      SYNC: '/api/orders/sync',
      STATISTICS: '/api/orders/statistics',
    },
    
    // Shipments
    SHIPMENTS: {
      LIST: '/api/shipments',
      CREATE: '/api/shipments',
      DETAIL: (id) => `/api/shipments/${id}`,
      UPDATE: (id) => `/api/shipments/${id}`,
      DELETE: (id) => `/api/shipments/${id}`,
      TRACKING: (id) => `/api/shipments/${id}/tracking`,
      TIMELINE: (id) => `/api/shipments/${id}/timeline`,
      ASSIGN: (id) => `/api/shipments/${id}/assign`,
      CANCEL: (id) => `/api/shipments/${id}/cancel`,
      BULK_UPDATE: '/api/shipments/bulk-update',
      STATISTICS: '/api/shipments/statistics',
      EXPORT: '/api/shipments/export',
    },
    
    // Courier Partners
    COURIERS: {
      LIST: '/api/couriers',
      CREATE: '/api/couriers',
      DETAIL: (id) => `/api/couriers/${id}`,
      UPDATE: (id) => `/api/couriers/${id}`,
      DELETE: (id) => `/api/couriers/${id}`,
      SERVICES: (id) => `/api/couriers/${id}/services`,
      CHECK_SERVICEABILITY: (id) => `/api/couriers/${id}/check-serviceability`,
      CALCULATE_RATE: (id) => `/api/couriers/${id}/calculate-rate`,
      PERFORMANCE: (id) => `/api/couriers/${id}/performance`,
    },
    
    // Courier Booking
    BOOKING: {
      CREATE: '/api/bookings',
      GENERATE_AWB: '/api/bookings/generate-awb',
      GENERATE_LABEL: (id) => `/api/bookings/${id}/generate-label`,
      CANCEL: (id) => `/api/bookings/${id}/cancel`,
    },
    
    // Warehouse
    WAREHOUSE: {
      LIST: '/api/warehouses',
      DETAIL: (id) => `/api/warehouses/${id}`,
      TASKS: '/api/warehouse/tasks',
      TASK_DETAIL: (id) => `/api/warehouse/tasks/${id}`,
      ASSIGN_TASK: '/api/warehouse/tasks/assign',
      COMPLETE_TASK: (id) => `/api/warehouse/tasks/${id}/complete`,
      PICKING_LIST: '/api/warehouse/picking-list',
      PENDING_QUEUE: '/api/warehouse/pending',
      STATISTICS: '/api/warehouse/statistics',
    },
    
    // Packing
    PACKING: {
      QUEUE: '/api/packing/queue',
      CREATE: '/api/packing',
      DETAIL: (id) => `/api/packing/${id}`,
      COMPLETE: (id) => `/api/packing/${id}/complete`,
      VERIFY: (id) => `/api/packing/${id}/verify`,
      UPLOAD_PHOTO: (id) => `/api/packing/${id}/upload-photo`,
    },
    
    // Dispatch
    DISPATCH: {
      PENDING: '/api/dispatch/pending',
      MANIFESTS: '/api/dispatch/manifests',
      CREATE_MANIFEST: '/api/dispatch/manifests',
      MANIFEST_DETAIL: (id) => `/api/dispatch/manifests/${id}`,
      ADD_SHIPMENT: (id) => `/api/dispatch/manifests/${id}/add-shipment`,
      CLOSE_MANIFEST: (id) => `/api/dispatch/manifests/${id}/close`,
      SCHEDULE_PICKUP: (id) => `/api/dispatch/manifests/${id}/schedule-pickup`,
      CONFIRM_PICKUP: (id) => `/api/dispatch/manifests/${id}/confirm-pickup`,
      PRINT_MANIFEST: (id) => `/api/dispatch/manifests/${id}/print`,
    },
    
    // Delivery
    DELIVERY: {
      ASSIGNMENTS: '/api/delivery/assignments',
      CREATE_ASSIGNMENT: '/api/delivery/assignments',
      ASSIGNMENT_DETAIL: (id) => `/api/delivery/assignments/${id}`,
      OUT_FOR_DELIVERY: '/api/delivery/out-for-delivery',
      RECORD_ATTEMPT: '/api/delivery/attempts',
      CONFIRM_DELIVERY: '/api/delivery/confirm',
      UPLOAD_POD: (id) => `/api/delivery/${id}/upload-pod`,
      UPDATE_LOCATION: (id) => `/api/delivery/assignments/${id}/location`,
    },
    
    // Returns & RTO
    RETURNS: {
      LIST: '/api/returns',
      CREATE: '/api/returns',
      DETAIL: (id) => `/api/returns/${id}`,
      APPROVE: (id) => `/api/returns/${id}/approve`,
      REJECT: (id) => `/api/returns/${id}/reject`,
      SCHEDULE_PICKUP: (id) => `/api/returns/${id}/schedule-pickup`,
      RECEIVE: (id) => `/api/returns/${id}/receive`,
      QC: (id) => `/api/returns/${id}/qc`,
      PROCESS_REFUND: (id) => `/api/returns/${id}/refund`,
    },
    
    RTO: {
      LIST: '/api/rto',
      DETAIL: (id) => `/api/rto/${id}`,
      RECEIVE: (id) => `/api/rto/${id}/receive`,
      RESOLVE: (id) => `/api/rto/${id}/resolve`,
      STATISTICS: '/api/rto/statistics',
    },
    
    // Staff
    STAFF: {
      LIST: '/api/staff',
      CREATE: '/api/staff',
      DETAIL: (id) => `/api/staff/${id}`,
      UPDATE: (id) => `/api/staff/${id}`,
      DELETE: (id) => `/api/staff/${id}`,
      ASSIGN_ROLE: (id) => `/api/staff/${id}/assign-role`,
      ASSIGN_PERMISSIONS: (id) => `/api/staff/${id}/permissions`,
      ACTIVITY: (id) => `/api/staff/${id}/activity`,
      PERFORMANCE: (id) => `/api/staff/${id}/performance`,
    },
    
    // Permissions & Roles
    PERMISSIONS: {
      LIST: '/api/permissions',
      ROLES: '/api/permissions/roles',
      ROLE_PERMISSIONS: (role) => `/api/permissions/roles/${role}`,
      CHECK: '/api/permissions/check',
    },
    
    // Notifications
    NOTIFICATIONS: {
      LIST: '/api/notifications',
      MARK_READ: (id) => `/api/notifications/${id}/read`,
      MARK_ALL_READ: '/api/notifications/mark-all-read',
      SETTINGS: '/api/notifications/settings',
      TEMPLATES: '/api/notifications/templates',
    },
    
    // WhatsApp
    WHATSAPP: {
      TEMPLATES: '/api/whatsapp/templates',
      SEND: '/api/whatsapp/send',
      SEND_BULK: '/api/whatsapp/send-bulk',
      LOGS: '/api/whatsapp/logs',
      STATUS: '/api/whatsapp/status',
    },
    
    // Email
    EMAIL: {
      TEMPLATES: '/api/email/templates',
      SEND: '/api/email/send',
      SEND_BULK: '/api/email/send-bulk',
      LOGS: '/api/email/logs',
      PREVIEW: '/api/email/preview',
    },
    
    // Automation
    AUTOMATION: {
      RULES: '/api/automation/rules',
      CREATE_RULE: '/api/automation/rules',
      RULE_DETAIL: (id) => `/api/automation/rules/${id}`,
      UPDATE_RULE: (id) => `/api/automation/rules/${id}`,
      DELETE_RULE: (id) => `/api/automation/rules/${id}`,
      TOGGLE_RULE: (id) => `/api/automation/rules/${id}/toggle`,
      LOGS: '/api/automation/logs',
      TEST_RULE: (id) => `/api/automation/rules/${id}/test`,
    },
    
    // Reports
    REPORTS: {
      DASHBOARD_STATS: '/api/reports/dashboard',
      SHIPMENT_REPORT: '/api/reports/shipments',
      COURIER_PERFORMANCE: '/api/reports/courier-performance',
      DELIVERY_SUCCESS: '/api/reports/delivery-success',
      STAFF_PERFORMANCE: '/api/reports/staff-performance',
      FINANCIAL: '/api/reports/financial',
      COD_RECONCILIATION: '/api/reports/cod-reconciliation',
      EXPORT: '/api/reports/export',
    },
    
    // AI Assistant
    AI: {
      CHAT: '/api/ai/chat',
      SUGGESTIONS: '/api/ai/suggestions',
      ANALYZE_SHIPMENT: (id) => `/api/ai/analyze-shipment/${id}`,
      RECOMMEND_COURIER: '/api/ai/recommend-courier',
      PREDICT_DELAYS: '/api/ai/predict-delays',
    },
    
    // Audit Logs
    AUDIT: {
      LIST: '/api/audit-logs',
      SHIPMENT_LOGS: (id) => `/api/audit-logs/shipment/${id}`,
      USER_LOGS: (id) => `/api/audit-logs/user/${id}`,
      EXPORT: '/api/audit-logs/export',
    },
    
    // Documents
    DOCUMENTS: {
      UPLOAD: '/api/documents/upload',
      LIST: (shipmentId) => `/api/documents/shipment/${shipmentId}`,
      DOWNLOAD: (id) => `/api/documents/${id}/download`,
      DELETE: (id) => `/api/documents/${id}`,
      GENERATE_LABEL: (shipmentId) => `/api/documents/shipment/${shipmentId}/label`,
      GENERATE_INVOICE: (shipmentId) => `/api/documents/shipment/${shipmentId}/invoice`,
      GENERATE_PACKING_SLIP: (shipmentId) => `/api/documents/shipment/${shipmentId}/packing-slip`,
    },
    
    // Settings
    SETTINGS: {
      GET: '/api/settings',
      UPDATE: '/api/settings',
      BUSINESS: '/api/settings/business',
      SHIPPING_RULES: '/api/settings/shipping-rules',
      NOTIFICATIONS: '/api/settings/notifications',
    },
    
    // Search
    SEARCH: {
      GLOBAL: '/api/search',
      ORDERS: '/api/search/orders',
      SHIPMENTS: '/api/search/shipments',
      CUSTOMERS: '/api/search/customers',
    },
  },
};

// API Response Status Codes
export const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  NO_CONTENT: 204,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_SERVER_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
};

// Request Headers
export const getAuthHeaders = () => {
  const token = localStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    ...(token && { Authorization: `Bearer ${token}` }),
  };
};

export const getMultipartHeaders = () => {
  const token = localStorage.getItem('token');
  return {
    ...(token && { Authorization: `Bearer ${token}` }),
    // Don't set Content-Type for multipart, browser will set it with boundary
  };
};
