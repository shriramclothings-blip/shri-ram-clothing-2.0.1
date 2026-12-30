export const ADMIN_ACCESS_ROLES = [
  'admin',
  'super_admin',
  'business_owner',
  'store_admin',
  'store_manager',
  'inventory_manager',
  'cashier',
  'warehouse_manager',
  'accountant',
  'auditor',
  'employee',
];

export const ERP_NAV_GROUPS = [
  {
    key: 'pos-management',
    label: 'POS Management',
    items: [
      { key: 'pos', label: 'POS Overview & Billing', icon: 'ScanLine', componentKey: 'pos-complete', permissions: ['pos.sales_billing', 'erp.manage_pos', 'erp.manage_orders'], description: 'Unified POS sales overview, billing monitor, and offline sync tracker.' },
      { key: 'pos-devices', label: 'Registered Devices', icon: 'Monitor', componentKey: 'pos-devices', permissions: ['pos.device_approve', 'erp.manage_pos', 'erp.manage_settings'], description: 'All registered Windows Desktop POS terminals, specs, and status controls.' },
      { key: 'pos-pending', label: 'Pending Registrations', icon: 'ShieldAlert', componentKey: 'pos-pending', permissions: ['pos.device_approve', 'erp.manage_pos'], description: 'Review and approve or reject new first-launch POS terminal installations.' },
      { key: 'pos-counters', label: 'Stores & Counters', icon: 'Store', componentKey: 'pos-counters', permissions: ['pos.employee_manage', 'erp.manage_settings'], description: 'Multi-store and multi-counter billing hierarchy.' },
      { key: 'counter-calls', label: 'Counter Staff Calls', icon: 'Phone', componentKey: 'counter-calls', permissions: ['pos.employee_manage', 'erp.manage_pos', 'erp.manage_settings'], description: 'Assign call-pickup employees per counter for live voice assistance from Customer Display to Android App.' },
      { key: 'pos-analytics', label: 'Download & Install Analytics', icon: 'BarChart3', componentKey: 'pos-analytics', permissions: ['pos.reports_financial', 'erp.view_reports'], description: 'Track server software downloads separately from verified installations and activations.' },
      { key: 'pos-releases', label: 'Application Updates', icon: 'Sparkles', componentKey: 'pos-releases', permissions: ['pos.settings_business', 'erp.manage_settings'], description: 'Publish signed desktop POS releases, staged rollouts, and mandatory updates.' },
    ],
  },
  {
    key: 'retail-erp',
    label: 'Business Operations',
    items: [
      { key: 'dashboard', label: 'Dashboard', icon: 'LayoutDashboard', componentKey: 'dashboard', permissions: ['erp.view_dashboard'], description: 'Unified enterprise dashboard with tenant-aware KPIs and live activity.' },
      { key: 'erp', label: 'Retail ERP', icon: 'Cpu', componentKey: 'erp', permissions: ['erp.view_dashboard'], description: 'ERP command center for business, store, and tenant context.' },
      { key: 'inventory', label: 'Inventory', icon: 'Boxes', componentKey: 'inventory', permissions: ['erp.manage_inventory'], description: 'Stock, batch, serial, movement history, and reorder control.' },
      { key: 'products', label: 'Products', icon: 'Package', componentKey: 'products', permissions: ['erp.manage_inventory'], description: 'Product catalog, pricing, variants, and merchandising controls.' },
      { key: 'size-templates', label: 'Size Templates & Guides', icon: 'Ruler', componentKey: 'size-templates', roles: ['super_admin', 'admin', 'store_admin', 'store_manager'], description: 'Manage letter, numerical waist, custom size templates & measurement charts.' },
      { key: 'categories', label: 'Categories', icon: 'FolderOpen', componentKey: 'categories', permissions: ['erp.manage_inventory'], description: 'Category hierarchy and product grouping controls.' },
      { key: 'brands', label: 'Brands', icon: 'BadgePercent', permissions: ['erp.manage_inventory'], description: 'Brand master data and merchandising segmentation.' },
      { key: 'customers', label: 'Customers', icon: 'UsersRound', permissions: ['erp.manage_orders', 'erp.manage_users'], description: 'Customer CRM, loyalty, credits, and purchase history.' },
      { key: 'suppliers', label: 'Suppliers', icon: 'Truck', permissions: ['erp.manage_suppliers'], description: 'Supplier profiles, ledgers, and procurement relationships.' },
      { key: 'purchases', label: 'Purchases', icon: 'ShoppingCart', permissions: ['erp.manage_suppliers'], description: 'Purchase orders, GRN, returns, freight, and allocations.' },
      { key: 'sales', label: 'Sales', icon: 'ReceiptText', componentKey: 'sales', permissions: ['erp.manage_orders'], description: 'Sales orders, invoices, payment state, and downstream fulfillment.' },
      { key: 'returns', label: 'Returns', icon: 'Undo2', permissions: ['erp.manage_orders'], description: 'Returns, exchanges, credit notes, and cancellation workflows.' },
      { key: 'warehouse', label: 'Warehouse', icon: 'Warehouse', componentKey: 'warehouse', permissions: ['erp.manage_warehouse', 'erp.manage_inventory'], description: 'Warehouses, transfers, rack management, and stock counting.' },
      { key: 'reports', label: 'Reports', icon: 'BarChart3', componentKey: 'reports', permissions: ['erp.view_reports'], description: 'Operational and financial reporting with export-ready views.' },
      { key: 'employees', label: 'Employees', icon: 'BriefcaseBusiness', permissions: ['erp.manage_users'], description: 'Employee master records, assignments, and access mapping.' },
      { key: 'id-cards', label: 'ID Card Management', icon: 'CreditCard', componentKey: 'id-cards', permissions: ['id_cards.view', 'id_cards.manage_employees', 'erp.manage_users'], description: 'Centralized CR80 employee ID cards, drag-and-drop designer, QR/barcode verification & exports.' },
      { key: 'employee-privileges', label: 'Employee Privileges', icon: 'BadgePercent', componentKey: 'employee-privileges', permissions: ['employee_benefits.manage', 'employee_benefits.view_reports', 'erp.manage_settings'], description: 'Flat 20% employee discount program controls, eligibility, exclusions & savings analytics.' },
      { key: 'attendance', label: 'Attendance', icon: 'CalendarClock', permissions: ['erp.manage_users'], description: 'Attendance capture, shift visibility, and workforce summaries.' },
      { key: 'payroll', label: 'Payroll', icon: 'DollarSign', permissions: ['erp.manage_users'], description: 'Employee payroll, salary processing, and payment tracking.' },
      { key: 'expenses', label: 'Expenses', icon: 'Wallet', permissions: ['erp.manage_finance'], description: 'Expense capture, approvals, and business cost tracking.' },
      { key: 'notifications', label: 'Notifications', icon: 'Bell', componentKey: 'notifications', permissions: ['erp.manage_notifications'], description: 'Push campaigns, alerts, and internal communications.' },
      { key: 'settings', label: 'Settings', icon: 'Settings', componentKey: 'settings', permissions: ['erp.manage_settings'], description: 'Core ERP behavior, taxes, invoice, printers, and integration settings.' },
      { key: 'business-settings', label: 'Business Settings', icon: 'Building2', componentKey: 'settings', permissions: ['erp.manage_settings'], description: 'Business-level branding, GST, financial year, and local configuration.' },
      { key: 'business-config', label: 'Business Config', icon: 'Cpu', componentKey: 'business-config', permissions: ['erp.manage_settings'], description: 'Tenant-specific config: tax, invoice, theme, features, notifications, checkout, and shipping.' },
      { key: 'store-management', label: 'Store Management', icon: 'Store', permissions: ['erp.manage_settings'], description: 'Store setup, mapping, and branch-level operational settings.' },
      { key: 'user-management', label: 'User Management', icon: 'ShieldCheck', componentKey: 'user-management', permissions: ['erp.manage_users'], description: 'Users, employees, and operational account administration.' },
      { key: 'role-management', label: 'Role Management', icon: 'KeyRound', roles: ['super_admin', 'business_owner', 'store_admin'], description: 'Role templates and permission assignments across the ERP.' },
      { key: 'audit-logs', label: 'Audit Logs', icon: 'FileClock', componentKey: 'audit-logs', permissions: ['erp.view_audit_logs'], description: 'Immutable activity tracking for admin, ERP, and stock events.' },
      { key: 'barcode-engine', label: 'Barcode Engine', icon: 'ScanLine', componentKey: 'barcode-engine', permissions: ['erp.manage_inventory'], description: 'Generate EAN13/Code128 barcodes and print 5025mm product labels.' },
      { key: 'invoice-designer', label: 'Invoice Designer', icon: 'Layout', componentKey: 'invoice-designer', permissions: ['erp.manage_settings'], description: 'Design invoice layout for thermal and A4 printing with live preview.' },
      { key: 'super-admin', label: 'Super Admin', icon: 'Crown', roles: ['super_admin'], description: 'Global businesses, stores, warehouses, and platform-wide controls.' },
    ],
  },
  {
    key: 'commerce-admin',
    label: 'Commerce Admin',
    items: [
      { key: 'order-docs',       label: 'Order & Docs Centre', icon: 'ReceiptText',  componentKey: 'order-docs',       roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager'], description: 'Advanced invoice generation, barcode/QR verification, packing slips, thermal labels, bulk ZIP, returns/credit notes & GST toggle.' },
      { key: 'homepage',         label: 'Homepage & CMS',     icon: 'Layout',       componentKey: 'homepage',         roles: ['super_admin', 'admin', 'business_owner'], description: 'Current storefront layout, banners, and content controls.' },
      { key: 'visual-builder',   label: 'Visual Builder',     icon: 'Sparkles',     componentKey: 'visual-builder',   roles: ['super_admin', 'admin', 'business_owner'], description: 'Drag-and-drop homepage builder with draft, preview, duplicate & publish controls.' },
      { key: 'media-library',    label: 'Media Library',      icon: 'Cloud',        componentKey: 'media-library',    roles: ['super_admin', 'admin', 'business_owner'], description: 'Centralized Cloudinary image & video library with folders, usage & cleanup.' },
      { key: 'recommendations',  label: 'Recommendation Studio', icon: 'BadgePercent', componentKey: 'recommendations', roles: ['super_admin', 'admin', 'business_owner'], description: 'Product matching, combos, discounts & real analytics.' },
      { key: 'orders',           label: 'Orders',             icon: 'ShoppingCart', componentKey: 'orders',           roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager'], description: 'All customer orders with full address, payment and item details.' },
      { key: 'fulfillment',        label: 'Fulfillment Center',    icon: 'Truck',        componentKey: 'fulfillment',        roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager'], description: 'Order fulfillment pipeline, COD collection, payment plans, invoices with barcode & QR, and payment confirmation workflows.' },
      { key: 'shipping-management',label: 'Shipping Management',   icon: 'Package',      componentKey: 'shipping-management',roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager', 'warehouse_manager'], description: 'Centralized shipping dashboard, packages, 4-code label templates, automatic POS printing, print queue & batch PDFs.' },
      { key: 'shipment-portal',    label: 'Shipment Portal',       icon: 'Truck',        componentKey: 'shipment-portal',    roles: ['super_admin', 'admin', 'business_owner'], description: 'Open the Shiv Novelty NX Shipment & Logistics Portal — courier booking, warehouse, packing, dispatch, delivery, returns, RTO, staff and reports.' },
      { key: 'invoices',         label: 'Invoices',           icon: 'ReceiptText',  componentKey: 'invoices',         roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager'], description: 'Invoice management with download, search, email and WhatsApp delivery.' },
      { key: 'delivery',         label: 'Delivery',           icon: 'MapPinned',    componentKey: 'delivery',         roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager'], description: 'Shipment flow, delivery status, and logistics coordination.' },
      { key: 'queries',          label: 'Queries',            icon: 'MessageSquare',componentKey: 'queries',          roles: ['super_admin', 'admin', 'business_owner', 'store_admin', 'store_manager'], description: 'Customer support queue and issue tracking.' },
      { key: 'reviews',          label: 'Reviews',            icon: 'Star',         componentKey: 'reviews',          roles: ['super_admin', 'admin', 'business_owner', 'store_admin'], description: 'Review moderation and product feedback visibility.' },
      { key: 'coupons',          label: 'Coupons',            icon: 'Tag',          componentKey: 'coupons',          roles: ['super_admin', 'admin', 'business_owner'], description: 'Coupon lifecycle and promotional management.' },
      { key: 'payment-settings', label: 'Payment & Checkout', icon: 'Wallet',       componentKey: 'payment-settings', roles: ['super_admin', 'admin', 'business_owner'], description: 'Control payment methods, shipping costs, and checkout options.' },
      { key: 'cloud',            label: 'Cloud Vault',        icon: 'Cloud',        componentKey: 'cloud',            roles: ['super_admin', 'admin', 'business_owner'], description: 'Admin media vault and secure asset controls.' },
    ],
  },
  {
    key: 'internal-communications',
    label: 'Internal Communications',
    items: [
      { key: 'email-center', label: 'Email Center', icon: 'Mail', componentKey: 'email-center', roles: ['admin', 'super_admin', 'business_owner'], description: 'Send updates, new launches, deals and custom emails to all or specific users.' },
      { key: 'whatsapp', label: 'WhatsApp Manager', icon: 'MessageSquare', componentKey: 'whatsapp', roles: ['admin', 'super_admin', 'business_owner'], description: 'Manage WhatsApp connection, OTP messages, order notifications and view message logs.' },
      { key: 'chat-support', label: 'Chat Support', icon: 'MessageSquare', componentKey: 'chat-support', roles: ['admin','super_admin','business_owner','store_admin','store_manager','cashier','warehouse_manager','accountant','employee'], description: 'Internal chat for admin and employee collaboration.' },
      { key: 'private-chat', label: 'Private Messages', icon: 'MessageCircle', componentKey: 'private-chat', roles: ['admin','super_admin','business_owner','store_admin','store_manager','cashier','warehouse_manager','accountant','employee'], description: 'Search users by email or phone and exchange private messages.' },
      { key: 'video-calls', label: 'Video Calls', icon: 'Video', componentKey: 'video-calls', roles: ['admin','super_admin','business_owner','store_admin','store_manager','cashier','warehouse_manager','accountant','employee'], description: 'Launch or join internal video meetings for the team.' },
      { key: 'voice-calls', label: 'Voice Calls', icon: 'Phone', componentKey: 'voice-calls', roles: ['admin','super_admin','business_owner','store_admin','store_manager','cashier','warehouse_manager','accountant','employee'], description: 'Internal voice call panel for admin and employee communications.' },
      { key: 'conversations', label: 'Conversation Monitor', icon: 'Eye', componentKey: 'conversations', roles: ['admin','super_admin','business_owner','store_admin','store_manager','cashier','warehouse_manager','accountant'], description: 'View any private conversation for security and auditing purposes.' },
    ],
  },
  {
    key: 'security',
    label: 'Security & Audit',
    items: [
      { key: 'private-file-collection', label: 'Private File Collection', icon: 'FolderLock', componentKey: 'private-file-collection', roles: ['admin', 'super_admin', 'business_owner', 'store_admin'], description: 'Private, admin-controlled customer document collection links, uploads, verification & storage.' },
      { key: 'login-sessions', label: 'Login Sessions', icon: 'ShieldCheck', componentKey: 'login-sessions', roles: ['admin', 'super_admin'], description: 'Full login audit — IP, location, device, browser, and session status for every user.' },
      { key: 'account-recovery', label: 'Account Recovery', icon: 'ShieldAlert', componentKey: 'account-recovery', roles: ['admin', 'super_admin'], description: 'Help users regain access — force-reset passwords, send OTPs, generate magic links and recovery keys. Manage recovery queries.' },
      { key: 'utm-tracker',    label: 'UTM Tracking', icon: 'Link2',       componentKey: 'utm-tracker',    roles: ['admin', 'super_admin'], description: 'UTM link management, analytics, and tracking.' },
      { key: 'utm-live-map',   label: 'Live Visitor Map', icon: 'MapPinned', componentKey: 'utm-live-map',  roles: ['admin', 'super_admin'], description: '3D globe visualization of real-time visitor locations and traffic.' },
      { key: 'ai-assistant',   label: 'AI Assistant',     icon: 'Sparkles',    componentKey: 'ai-assistant',   roles: ['admin', 'super_admin'], description: 'Gemini AI — live business briefings, revenue, users, inventory alerts by voice or text.' },
      { key: 'audit-logs',     label: 'Audit Logs',     icon: 'FileClock',   componentKey: 'audit-logs',     permissions: ['erp.view_audit_logs'], description: 'Immutable log of every admin action taken in the system.' },
      { key: 'role-management',label: 'Role Management',icon: 'KeyRound',    componentKey: 'role-management',roles: ['super_admin'], description: 'Define permissions and role access across all modules.' },
    ],
  },
  {
    key: 'seller-marketplace',
    label: 'Seller Marketplace',
    items: [
      { key: 'seller-overview',  label: 'Seller Overview',   icon: 'Store',       componentKey: 'seller-overview',  roles: ['admin','super_admin'], description: 'Marketplace KPIs — active sellers, pending KYC, product approvals, and GMV.' },
      { key: 'seller-accounts',  label: 'Seller Accounts',   icon: 'UsersRound',  componentKey: 'seller-accounts',  roles: ['admin','super_admin'], description: 'All seller accounts with verification status, actions and detail view.' },
      { key: 'seller-kyc',       label: 'KYC Review',        icon: 'ShieldCheck', componentKey: 'seller-kyc',       roles: ['admin','super_admin'], description: 'Review and approve or reject seller KYC document submissions.' },
      { key: 'seller-products',  label: 'Product Approvals', icon: 'Package',     componentKey: 'seller-products',  roles: ['admin','super_admin'], description: 'Review, approve or reject product listings submitted by sellers.' },
      { key: 'seller-payouts',   label: 'Seller Payouts',    icon: 'Wallet',      componentKey: 'seller-payouts',   roles: ['admin','super_admin'], description: 'Create, track and mark seller commission payouts.' },
      { key: 'seller-audit',     label: 'Seller Audit',      icon: 'FileClock',   componentKey: 'seller-audit',     roles: ['admin','super_admin'], description: 'Immutable audit trail for all seller management actions.' },
    ],
  },
  {
    key: 'influencer-management',
    label: 'Influencer & Affiliate',
    items: [
      { key: 'influencers',     label: 'Influencers',         icon: 'UsersRound',   componentKey: 'influencers',      roles: ['admin','super_admin'], description: 'Manage influencer accounts, profiles, commissions and status.' },
      { key: 'inf-campaigns',   label: 'Campaigns',           icon: 'Megaphone',    componentKey: 'inf-campaigns',    roles: ['admin','super_admin'], description: 'Create and manage influencer marketing campaigns.' },
      { key: 'inf-links',       label: 'Tracking Links',      icon: 'Link2',        componentKey: 'inf-links',        roles: ['admin','super_admin'], description: 'UTM / referral tracking links assigned to influencers.' },
      { key: 'inf-conversions', label: 'Conversions',         icon: 'ShoppingCart', componentKey: 'inf-conversions',  roles: ['admin','super_admin'], description: 'All attributed orders and commission records.' },
      { key: 'inf-payouts',     label: 'Payouts',             icon: 'Wallet',       componentKey: 'inf-payouts',      roles: ['admin','super_admin'], description: 'Create, approve and track influencer payouts.' },
      { key: 'inf-withdrawals', label: 'Withdrawal Requests', icon: 'DollarSign',   componentKey: 'inf-withdrawals',  roles: ['admin','super_admin'], description: 'Review and process influencer withdrawal requests with payment details and UPI QR.' },
      { key: 'inf-fraud',       label: 'Fraud & Security',    icon: 'ShieldCheck',  componentKey: 'inf-fraud',        roles: ['admin','super_admin'], description: 'Fraud event monitoring and influencer risk management.' },
      { key: 'inf-audit',       label: 'Influencer Audit',    icon: 'FileClock',    componentKey: 'inf-audit',        roles: ['admin','super_admin'], description: 'Immutable audit trail for all influencer management actions.' },
    ],
  },
  {
    key: 'noren-messaging',
    label: 'Social Studio',
    items: [
      { key: 'social-dashboard', label: 'Social Dashboard', icon: 'LayoutDashboard', componentKey: 'social-workspace', roles: ['admin','super_admin'], description: 'Overview of platform social engagement, total posts, reels, DMs and active users.' },
      { key: 'social-users',     label: 'Users & Verification', icon: 'UsersRound', componentKey: 'social-workspace', roles: ['admin','super_admin'], description: 'Manage social user accounts, blue verification badges, suspensions and bans.' },
      { key: 'social-posts',     label: 'Posts',            icon: 'Package',     componentKey: 'social-workspace', roles: ['admin','super_admin'], description: 'Review, moderate and search all user post submissions and media.' },
      { key: 'social-reels',     label: 'Reels',            icon: 'Video',       componentKey: 'social-workspace', roles: ['admin','super_admin'], description: 'Manage short-form vertical video reels feed and metrics.' },
      { key: 'social-stories',   label: 'Stories',          icon: 'Sparkles',    componentKey: 'social-workspace', roles: ['admin','super_admin'], description: 'Monitor 24-hour ephemeral active stories and viewer reactions.' },
      { key: 'social-reports',   label: 'Reports & Moderation Queue', icon: 'AlertTriangle', componentKey: 'social-workspace', roles: ['admin','super_admin'], description: 'Content moderation pipeline for spam, harassment and policy violations.' },
      { key: 'social-flags',     label: 'Feature Flags',    icon: 'Settings',    componentKey: 'social-workspace', roles: ['admin','super_admin'], description: 'Toggle social features live without redeploying (reels, stories, calling).' },
      { key: 'social-audit',     label: 'Social Audit Trail', icon: 'FileClock', componentKey: 'social-workspace', roles: ['admin','super_admin'], description: 'Immutable log of administrative moderation and feature changes.' },
    ],
  },
];

export const ADMIN_ROUTE_ALIASES = {
  overview: 'dashboard',
  orders: 'orders',
  'sales-orders': 'sales',
  users: 'user-management',
  'private-files': 'private-file-collection',
  'private-file-collection': 'private-file-collection',
  // WhatsApp module alias
  'whatsapp-manager': 'whatsapp',
  // UTM module aliases
  'utm-tracker': 'utm-tracker',
  'utm-live-map': 'utm-live-map',
  // Seller module aliases
  'seller-overview':  'seller-overview',
  'seller-accounts':  'seller-accounts',
  'seller-kyc':       'seller-kyc',
  'seller-products':  'seller-products',
  'seller-payouts':   'seller-payouts',
  'seller-audit':     'seller-audit',
  // Influencer module aliases
  'influencer-campaigns':  'inf-campaigns',
  'influencer-links':      'inf-links',
  'influencer-conversions':'inf-conversions',
  'influencer-payouts':    'inf-payouts',
  'influencer-withdrawals':'inf-withdrawals',
  'influencer-fraud':      'inf-fraud',
  'influencer-audit':      'inf-audit',
};

export const ERP_MODULE_MAP = Object.fromEntries(
  ERP_NAV_GROUPS.flatMap((group) => group.items).map((item) => [item.key, item])
);

export const canAccessModule = (user, module) => {
  if (!user || !module) return false;

  // super_admin gets full access to everything — no exceptions
  if (user.role === 'super_admin') return true;

  // admin gets full access to everything
  if (user.role === 'admin') return true;

  // Role-restricted items
  if (module.roles?.length) {
    return module.roles.includes(user.role);
  }

  // Permission-restricted items
  if (!module.permissions?.length) {
    return true; // no restrictions = visible to all authenticated admin roles
  }

  const userPermissions = user.permissions || [];
  return module.permissions.some((permission) => userPermissions.includes(permission));
};

export const getVisibleNavGroups = (user) => {
  if (!user) return [];

  // super_admin and admin see everything — all groups, all items
  if (user.role === 'super_admin' || user.role === 'admin') {
    return ERP_NAV_GROUPS;
  }

  return ERP_NAV_GROUPS
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => canAccessModule(user, item)),
    }))
    .filter((group) => group.items.length > 0);
};
