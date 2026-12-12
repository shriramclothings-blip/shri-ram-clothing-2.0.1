// ═══════════════════════════════════════════════════════════════════════════════
// APPLICATION CONSTANTS
// ═══════════════════════════════════════════════════════════════════════════════

export const APP_NAME = import.meta.env.VITE_PORTAL_NAME || 'Shri Ram Clothings Shipment Portal';
export const APP_VERSION = import.meta.env.VITE_PORTAL_VERSION || '1.0.0';

// ─── Shipment Statuses ──────────────────────────────────────────────────────────
export const SHIPMENT_STATUSES = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  READY_FOR_DISPATCH: 'ready_for_dispatch',
  MANIFESTED: 'manifested',
  PICKED_UP: 'picked_up',
  IN_TRANSIT: 'in_transit',
  OUT_FOR_DELIVERY: 'out_for_delivery',
  DELIVERED: 'delivered',
  DELIVERY_ATTEMPTED: 'delivery_attempted',
  DELIVERY_FAILED: 'delivery_failed',
  RTO_INITIATED: 'rto_initiated',
  RTO_IN_TRANSIT: 'rto_in_transit',
  RTO_DELIVERED: 'rto_delivered',
  CANCELLED: 'cancelled',
  RETURNED: 'returned',
};

export const SHIPMENT_STATUS_LABELS = {
  [SHIPMENT_STATUSES.PENDING]: 'Pending',
  [SHIPMENT_STATUSES.PROCESSING]: 'Processing',
  [SHIPMENT_STATUSES.READY_FOR_DISPATCH]: 'Ready for Dispatch',
  [SHIPMENT_STATUSES.MANIFESTED]: 'Manifested',
  [SHIPMENT_STATUSES.PICKED_UP]: 'Picked Up',
  [SHIPMENT_STATUSES.IN_TRANSIT]: 'In Transit',
  [SHIPMENT_STATUSES.OUT_FOR_DELIVERY]: 'Out for Delivery',
  [SHIPMENT_STATUSES.DELIVERED]: 'Delivered',
  [SHIPMENT_STATUSES.DELIVERY_ATTEMPTED]: 'Delivery Attempted',
  [SHIPMENT_STATUSES.DELIVERY_FAILED]: 'Delivery Failed',
  [SHIPMENT_STATUSES.RTO_INITIATED]: 'RTO Initiated',
  [SHIPMENT_STATUSES.RTO_IN_TRANSIT]: 'RTO In Transit',
  [SHIPMENT_STATUSES.RTO_DELIVERED]: 'RTO Delivered',
  [SHIPMENT_STATUSES.CANCELLED]: 'Cancelled',
  [SHIPMENT_STATUSES.RETURNED]: 'Returned',
};

export const SHIPMENT_STATUS_COLORS = {
  [SHIPMENT_STATUSES.PENDING]: 'gray',
  [SHIPMENT_STATUSES.PROCESSING]: 'blue',
  [SHIPMENT_STATUSES.READY_FOR_DISPATCH]: 'purple',
  [SHIPMENT_STATUSES.MANIFESTED]: 'indigo',
  [SHIPMENT_STATUSES.PICKED_UP]: 'cyan',
  [SHIPMENT_STATUSES.IN_TRANSIT]: 'blue',
  [SHIPMENT_STATUSES.OUT_FOR_DELIVERY]: 'yellow',
  [SHIPMENT_STATUSES.DELIVERED]: 'green',
  [SHIPMENT_STATUSES.DELIVERY_ATTEMPTED]: 'orange',
  [SHIPMENT_STATUSES.DELIVERY_FAILED]: 'red',
  [SHIPMENT_STATUSES.RTO_INITIATED]: 'orange',
  [SHIPMENT_STATUSES.RTO_IN_TRANSIT]: 'orange',
  [SHIPMENT_STATUSES.RTO_DELIVERED]: 'red',
  [SHIPMENT_STATUSES.CANCELLED]: 'red',
  [SHIPMENT_STATUSES.RETURNED]: 'orange',
};

// ─── Order Statuses ─────────────────────────────────────────────────────────────
export const ORDER_STATUSES = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  PROCESSING: 'processing',
  SHIPPED: 'shipped',
  DELIVERED: 'delivered',
  CANCELLED: 'cancelled',
  REFUNDED: 'refunded',
};

// ─── Payment Methods ────────────────────────────────────────────────────────────
export const PAYMENT_METHODS = {
  COD: 'cod',
  PREPAID: 'prepaid',
  UPI: 'upi',
  CARD: 'card',
  NET_BANKING: 'netbanking',
  WALLET: 'wallet',
};

export const PAYMENT_METHOD_LABELS = {
  [PAYMENT_METHODS.COD]: 'Cash on Delivery',
  [PAYMENT_METHODS.PREPAID]: 'Prepaid',
  [PAYMENT_METHODS.UPI]: 'UPI',
  [PAYMENT_METHODS.CARD]: 'Card',
  [PAYMENT_METHODS.NET_BANKING]: 'Net Banking',
  [PAYMENT_METHODS.WALLET]: 'Wallet',
};

// ─── User Roles ─────────────────────────────────────────────────────────────────
export const USER_ROLES = {
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  SHIPMENT_MANAGER: 'shipment_manager',
  WAREHOUSE_MANAGER: 'warehouse_manager',
  PACKING_STAFF: 'packing_staff',
  DISPATCH_STAFF: 'dispatch_staff',
  COURIER_OPERATOR: 'courier_operator',
  DELIVERY_COORDINATOR: 'delivery_coordinator',
  DELIVERY_PERSONNEL: 'delivery_personnel',
  CUSTOMER_SUPPORT: 'customer_support',
  VIEWER: 'viewer',
};

export const USER_ROLE_LABELS = {
  [USER_ROLES.SUPER_ADMIN]: 'Super Administrator',
  [USER_ROLES.ADMIN]: 'Administrator',
  [USER_ROLES.SHIPMENT_MANAGER]: 'Shipment Manager',
  [USER_ROLES.WAREHOUSE_MANAGER]: 'Warehouse Manager',
  [USER_ROLES.PACKING_STAFF]: 'Packing Staff',
  [USER_ROLES.DISPATCH_STAFF]: 'Dispatch Staff',
  [USER_ROLES.COURIER_OPERATOR]: 'Courier Operator',
  [USER_ROLES.DELIVERY_COORDINATOR]: 'Delivery Coordinator',
  [USER_ROLES.DELIVERY_PERSONNEL]: 'Delivery Personnel',
  [USER_ROLES.CUSTOMER_SUPPORT]: 'Customer Support',
  [USER_ROLES.VIEWER]: 'Viewer',
};

// Role → default permission map (mirrors backend ROLE_PERMISSIONS;
// backend always enforces the authoritative version)
export const ROLE_DEFAULT_PERMISSIONS = {
  super_admin: ['*'],
  admin: ['*'],
  shipment_manager: ['orders.view','shipments.view','shipments.create','shipments.edit','shipments.cancel','courier.view','courier.book','dispatch.view','dispatch.manage','delivery.view','delivery.update','returns.view','returns.manage','reports.view','ai.use'],
  warehouse_manager: ['orders.view','shipments.view','warehouse.view','warehouse.manage','packing.view','packing.manage','dispatch.view','reports.view','ai.use'],
  packing_staff: ['orders.view','shipments.view','packing.view','packing.manage'],
  dispatch_staff: ['orders.view','shipments.view','dispatch.view','dispatch.manage'],
  courier_operator: ['orders.view','shipments.view','shipments.create','courier.view','courier.book'],
  delivery_coordinator: ['shipments.view','delivery.view','delivery.manage','returns.view','reports.view'],
  delivery_personnel: ['shipments.view','delivery.update'],
  customer_support: ['orders.view','shipments.view','returns.view'],
  viewer: ['orders.view','shipments.view','reports.view'],
};

export const PERMISSIONS = {
  // Orders
  ORDERS_VIEW: 'orders.view',
  ORDERS_EDIT: 'orders.edit',
  
  // Shipments
  SHIPMENTS_VIEW: 'shipments.view',
  SHIPMENTS_CREATE: 'shipments.create',
  SHIPMENTS_EDIT: 'shipments.edit',
  SHIPMENTS_CANCEL: 'shipments.cancel',
  SHIPMENTS_DELETE: 'shipments.delete',
  
  // Courier
  COURIER_VIEW: 'courier.view',
  COURIER_MANAGE: 'courier.manage',
  COURIER_BOOK: 'courier.book',
  
  // Warehouse
  WAREHOUSE_VIEW: 'warehouse.view',
  WAREHOUSE_MANAGE: 'warehouse.manage',
  
  // Packing
  PACKING_VIEW: 'packing.view',
  PACKING_MANAGE: 'packing.manage',
  
  // Dispatch
  DISPATCH_VIEW: 'dispatch.view',
  DISPATCH_MANAGE: 'dispatch.manage',
  
  // Delivery
  DELIVERY_VIEW: 'delivery.view',
  DELIVERY_UPDATE: 'delivery.update',
  DELIVERY_MANAGE: 'delivery.manage',
  
  // Returns
  RETURNS_VIEW: 'returns.view',
  RETURNS_MANAGE: 'returns.manage',
  RETURNS_APPROVE: 'returns.approve',
  
  // Staff
  STAFF_VIEW: 'staff.view',
  STAFF_MANAGE: 'staff.manage',
  
  // Reports
  REPORTS_VIEW: 'reports.view',
  REPORTS_EXPORT: 'reports.export',
  FINANCIAL_VIEW: 'financial.view',
  
  // Settings
  SETTINGS_VIEW: 'settings.view',
  SETTINGS_MANAGE: 'settings.manage',
  
  // AI
  AI_USE: 'ai.use',
  
  // Audit
  AUDIT_VIEW: 'audit.view',
};

// ─── Courier Integration Types ──────────────────────────────────────────────────
export const COURIER_INTEGRATION_TYPES = {
  API: 'api',
  MANUAL: 'manual',
  WEBHOOK: 'webhook',
  FTP: 'ftp',
};

// ─── Shipment Types ─────────────────────────────────────────────────────────────
export const SHIPMENT_TYPES = {
  FORWARD: 'forward',
  RETURN: 'return',
  REPLACEMENT: 'replacement',
  EXCHANGE: 'exchange',
};

// ─── Shipment Methods ───────────────────────────────────────────────────────────
export const SHIPMENT_METHODS = {
  STANDARD: 'standard',
  EXPRESS: 'express',
  SAME_DAY: 'same_day',
  INTERNATIONAL: 'international',
};

// ─── Priority Levels ────────────────────────────────────────────────────────────
export const PRIORITY_LEVELS = {
  LOW: 'low',
  NORMAL: 'normal',
  HIGH: 'high',
  URGENT: 'urgent',
};

export const PRIORITY_COLORS = {
  [PRIORITY_LEVELS.LOW]: 'gray',
  [PRIORITY_LEVELS.NORMAL]: 'blue',
  [PRIORITY_LEVELS.HIGH]: 'orange',
  [PRIORITY_LEVELS.URGENT]: 'red',
};

// ─── Task Types ─────────────────────────────────────────────────────────────────
export const TASK_TYPES = {
  PICKING: 'picking',
  PACKING: 'packing',
  QC: 'qc',
  SORTING: 'sorting',
  RECEIVING: 'receiving',
  PUT_AWAY: 'put_away',
};

// ─── Task Statuses ──────────────────────────────────────────────────────────────
export const TASK_STATUSES = {
  PENDING: 'pending',
  ASSIGNED: 'assigned',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  ON_HOLD: 'on_hold',
};

// ─── Return Reasons ─────────────────────────────────────────────────────────────
export const RETURN_REASONS = {
  DEFECTIVE: 'defective',
  WRONG_PRODUCT: 'wrong_product',
  SIZE_ISSUE: 'size_issue',
  COLOR_MISMATCH: 'color_mismatch',
  QUALITY_ISSUE: 'quality_issue',
  NOT_AS_DESCRIBED: 'not_as_described',
  CHANGED_MIND: 'changed_mind',
  DAMAGED: 'damaged',
  OTHER: 'other',
};

export const RETURN_REASON_LABELS = {
  [RETURN_REASONS.DEFECTIVE]: 'Defective Product',
  [RETURN_REASONS.WRONG_PRODUCT]: 'Wrong Product',
  [RETURN_REASONS.SIZE_ISSUE]: 'Size Issue',
  [RETURN_REASONS.COLOR_MISMATCH]: 'Color Mismatch',
  [RETURN_REASONS.QUALITY_ISSUE]: 'Quality Issue',
  [RETURN_REASONS.NOT_AS_DESCRIBED]: 'Not as Described',
  [RETURN_REASONS.CHANGED_MIND]: 'Changed Mind',
  [RETURN_REASONS.DAMAGED]: 'Damaged in Transit',
  [RETURN_REASONS.OTHER]: 'Other',
};

// ─── Date Range Presets ─────────────────────────────────────────────────────────
export const DATE_RANGES = {
  TODAY: 'today',
  YESTERDAY: 'yesterday',
  LAST_7_DAYS: 'last_7_days',
  LAST_30_DAYS: 'last_30_days',
  THIS_MONTH: 'this_month',
  LAST_MONTH: 'last_month',
  CUSTOM: 'custom',
};

export const DATE_RANGE_LABELS = {
  [DATE_RANGES.TODAY]: 'Today',
  [DATE_RANGES.YESTERDAY]: 'Yesterday',
  [DATE_RANGES.LAST_7_DAYS]: 'Last 7 Days',
  [DATE_RANGES.LAST_30_DAYS]: 'Last 30 Days',
  [DATE_RANGES.THIS_MONTH]: 'This Month',
  [DATE_RANGES.LAST_MONTH]: 'Last Month',
  [DATE_RANGES.CUSTOM]: 'Custom Range',
};

// ─── Notification Types ─────────────────────────────────────────────────────────
export const NOTIFICATION_TYPES = {
  INFO: 'info',
  SUCCESS: 'success',
  WARNING: 'warning',
  ERROR: 'error',
  SHIPMENT: 'shipment',
  ORDER: 'order',
  DELIVERY: 'delivery',
  RETURN: 'return',
  SYSTEM: 'system',
};

// ─── Chart Colors ───────────────────────────────────────────────────────────────
export const CHART_COLORS = {
  PRIMARY: '#0ea5e9',
  SUCCESS: '#22c55e',
  WARNING: '#f59e0b',
  DANGER: '#ef4444',
  INFO: '#3b82f6',
  PURPLE: '#a855f7',
  PINK: '#ec4899',
  INDIGO: '#6366f1',
  TEAL: '#14b8a6',
  ORANGE: '#f97316',
};

// ─── Pagination ─────────────────────────────────────────────────────────────────
export const PAGINATION = {
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 20,
  LIMIT_OPTIONS: [10, 20, 50, 100],
};

// ─── File Upload ────────────────────────────────────────────────────────────────
export const FILE_UPLOAD = {
  MAX_SIZE: 5 * 1024 * 1024, // 5MB
  ALLOWED_TYPES: ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'],
  ALLOWED_IMAGE_TYPES: ['image/jpeg', 'image/png', 'image/jpg'],
  ALLOWED_DOCUMENT_TYPES: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
};

// ─── Local Storage Keys ─────────────────────────────────────────────────────────
export const STORAGE_KEYS = {
  TOKEN: 'token',
  USER: 'user',
  THEME: 'theme',
  SIDEBAR_STATE: 'sidebarState',
  FILTERS: 'filters',
  PREFERENCES: 'preferences',
};

// ─── Socket Events ──────────────────────────────────────────────────────────────
export const SOCKET_EVENTS = {
  CONNECT: 'connect',
  DISCONNECT: 'disconnect',
  SHIPMENT_UPDATED: 'shipment:updated',
  TRACKING_UPDATED: 'tracking:updated',
  ORDER_CREATED: 'order:created',
  NOTIFICATION: 'notification',
  STAFF_ACTIVITY: 'staff:activity',
};

// ─── Export Formats ─────────────────────────────────────────────────────────────
export const EXPORT_FORMATS = {
  CSV: 'csv',
  EXCEL: 'excel',
  PDF: 'pdf',
};

// ─── Barcode Types ──────────────────────────────────────────────────────────────
export const BARCODE_TYPES = {
  ORDER: 'order',
  SHIPMENT: 'shipment',
  AWB: 'awb',
  PRODUCT: 'product',
  QR: 'qr',
};
