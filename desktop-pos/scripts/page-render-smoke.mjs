import assert from 'node:assert/strict';
import { createServer } from 'vite';
import React from 'react';
import { renderToString } from 'react-dom/server';

// Exercise initial renders without contacting the POS backend.
const server = await createServer({
  server: { middlewareMode: true }, appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});
const props = {
  user: { role: 'admin', permissions: [] },
  settings: {}, deviceInfo: {}, appInfo: {}, products: [], dashboardKpis: {},
  notify: () => {}, onNavigate: () => {}, isOnline: true,
};
const pages = {
  BarcodeLabelStudio: ['default'], NewSalePage: ['default'],
  ShippingLabelsView: ['default'],
  ProductManagementView: ['default'], InventoryControlView: ['default'],
  DesktopEmployeeIdPortal: ['default'],
  DashboardAndCatalogViews: ['DashboardView', 'OrdersView', 'CustomersView', 'ReturnsView'],
  OperationsAndAdminViews: ['PaymentsView', 'CashRegisterView', 'ShiftManagementView', 'SalesReportsView', 'EmployeesView', 'DevicesView', 'SynchronizationView', 'SettingsView'],
  WhatsAppPosView: ['default'],
};

try {
  for (const [file, exports] of Object.entries(pages)) {
    const pageModule = await server.ssrLoadModule(`/src/pages/${file}.jsx`);
    for (const name of exports) {
      assert.ok(pageModule[name], `Missing page export ${file}.${name}`);
      const html = renderToString(React.createElement(pageModule[name], props));
      assert.ok(html.length, `Empty initial render for ${file}.${name}`);
      console.log(`PASS ${file}.${name}`);
    }
  }
} finally {
  await server.close();
}
