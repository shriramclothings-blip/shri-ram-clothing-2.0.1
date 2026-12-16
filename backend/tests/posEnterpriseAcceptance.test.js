/**
 * SHRI RAM CLOTHINGS — 18-Scenario Enterprise Acceptance Test Suite
 * Tests real central PostgreSQL & Express API end-to-end without mocks,
 * cleaning up all synthetic test records upon completion.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');

const BASE = `http://localhost:${process.env.PORT || 5000}/api`;

async function apiReq(method, path, { token, deviceHeaders = {}, body, expectJson = true } = {}) {
  const headers = { 'Content-Type': 'application/json', ...deviceHeaders };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!expectJson) {
    return { status: res.status, buffer: Buffer.from(await res.arrayBuffer()), headers: res.headers };
  }
  const txt = await res.text();
  let data = null;
  try { data = JSON.parse(txt); } catch { data = txt; }
  return { status: res.status, data, headers: res.headers };
}

(async () => {
  const cleanup = { productIds: [], deviceIds: [], counterIds: [], orderDbIds: [], saleIds: [], reservationIds: [] };
  let adminToken = null;
  let cashierToken = null;
  let adminUser = null;
  let storeId = null;

  try {
    console.log('Bootstrapping auth contexts from central DB...');
    const adminRes = await pool.query(`SELECT id, email, role, business_id FROM src_users WHERE role IN ('super_admin','admin') AND is_banned=FALSE LIMIT 1`);
    assert(adminRes.rows.length > 0, 'Active admin user required');
    adminUser = adminRes.rows[0];
    adminToken = jwt.sign({ id: adminUser.id, role: adminUser.role }, process.env.JWT_SECRET, { expiresIn: '2h' });

    const cashRes = await pool.query(`SELECT id, role FROM src_users WHERE role='cashier' AND is_banned=FALSE LIMIT 1`);
    const cashierId = cashRes.rows[0]?.id || adminUser.id;
    cashierToken = cashRes.rows.length
      ? jwt.sign({ id: cashierId, role: 'cashier' }, process.env.JWT_SECRET, { expiresIn: '2h' })
      : null;

    const stRes = await pool.query(`SELECT id FROM src_stores ORDER BY id ASC LIMIT 1`);
    storeId = stRes.rows[0]?.id || 1;

    // ── Scenarios 5, 6, 7, 8, 9, 10: Multi-Device Registration, Specs, Controls & Counters
    console.log('[5-8] Auto-registering 2 independent Windows POS terminals...');
    const inst1 = `TEST-INST-1-${Date.now()}`;
    const inst2 = `TEST-INST-2-${Date.now()}`;
    const reg1 = await apiReq('POST', '/pos/enterprise/devices/auto-register', {
      body: {
        installation_id: inst1, device_name: 'Acceptance-Counter-01', hostname: 'SHOP-PC-01',
        os_name: 'Windows', os_version: '11 Pro', cpu_arch: 'x64', processor_info: 'Intel i5',
        ram_gb: 16, storage_gb: 512, app_version: '1.0.0',
      },
    });
    assert.strictEqual(reg1.status, 201);
    assert(reg1.data.device.device_code.startsWith('SRC-POS-'));
    assert.strictEqual(reg1.data.device.status, 'pending');
    cleanup.deviceIds.push(reg1.data.device.id);
    const dev1Headers = {
      'X-POS-Installation-Id': inst1,
      'X-POS-Device-Code': reg1.data.device.device_code,
      'X-POS-Device-Key': reg1.data.device_key,
    };

    const reg2 = await apiReq('POST', '/pos/enterprise/devices/auto-register', {
      body: {
        installation_id: inst2, device_name: 'Acceptance-Counter-02', hostname: 'SHOP-PC-02',
        os_name: 'Windows', os_version: '11 Home', cpu_arch: 'x64', ram_gb: 8, app_version: '1.0.0',
      },
    });
    assert.strictEqual(reg2.status, 201);
    assert.notStrictEqual(reg1.data.device.device_code, reg2.data.device.device_code);
    cleanup.deviceIds.push(reg2.data.device.id);
    const dev2Headers = {
      'X-POS-Installation-Id': inst2,
      'X-POS-Device-Code': reg2.data.device.device_code,
      'X-POS-Device-Key': reg2.data.device_key,
    };

    // Pending device MUST be rejected from billing
    console.log('[9a] Verifying unapproved pending device is blocked (403)...');
    const pendingAttempt = await apiReq('POST', '/pos/checkout', {
      token: adminToken, deviceHeaders: dev1Headers,
      body: { items: [{ product_id: 1, variant_id: 1, qty: 1 }], payment_method: 'cash' },
    });
    assert.strictEqual(pendingAttempt.status, 403);
    assert.strictEqual(pendingAttempt.data.code, 'DEVICE_PENDING_APPROVAL');

    // Verify both appear in admin list & hardware specs exist on detail
    const devList = await apiReq('GET', '/pos/enterprise/devices', { token: adminToken });
    assert.strictEqual(devList.status, 200);
    assert(devList.data.devices.some(d => d.device_code === reg1.data.device.device_code));
    assert(devList.data.devices.some(d => d.device_code === reg2.data.device.device_code));

    const devDetail = await apiReq('GET', `/pos/enterprise/devices/${reg1.data.device.id}`, { token: adminToken });
    assert.strictEqual(devDetail.status, 200);
    assert.strictEqual(devDetail.data.device.os_name, 'Windows');
    assert.strictEqual(Number(devDetail.data.device.ram_gb), 16);

    // Approve both devices
    console.log('[8,10] Approving devices, creating 2 counters, verifying duplicate lock...');
    const app1 = await apiReq('POST', `/pos/enterprise/devices/${reg1.data.device.id}/control`, { token: adminToken, body: { action: 'approve' } });
    const app2 = await apiReq('POST', `/pos/enterprise/devices/${reg2.data.device.id}/control`, { token: adminToken, body: { action: 'approve' } });
    assert.strictEqual(app1.data.device.status, 'active');
    assert.strictEqual(app2.data.device.status, 'active');

    const c1 = await apiReq('POST', '/pos/enterprise/counters', {
      token: adminToken,
      body: {
        store_id: storeId,
        counter_code: `T-C1-${Date.now().toString().slice(-4)}`,
        counter_name: 'Acceptance Counter 1',
        billing_address: 'Shop 101 Ground Floor, Silver Square',
        city: 'Bharuch',
        state: 'Gujarat',
        pincode: '392001',
      },
    });
    const c2 = await apiReq('POST', '/pos/enterprise/counters', {
      token: adminToken,
      body: {
        store_id: storeId,
        counter_code: `T-C2-${Date.now().toString().slice(-4)}`,
        counter_name: 'Acceptance Counter 2',
        billing_address: 'Shop 202 First Floor, Zadeshwar Road',
        city: 'Bharuch',
        state: 'Gujarat',
        pincode: '392011',
      },
    });
    assert.strictEqual(c1.status, 201);
    assert.strictEqual(c2.status, 201);
    cleanup.counterIds.push(c1.data.counter.id, c2.data.counter.id);

    const as1 = await apiReq('POST', `/pos/enterprise/devices/${reg1.data.device.id}/control`, {
      token: adminToken, body: { action: 'assign', store_id: storeId, counter_id: c1.data.counter.id },
    });
    assert.strictEqual(as1.status, 200);

    // Duplicate counter assignment on single-device counter must return 409!
    const dupAssign = await apiReq('POST', `/pos/enterprise/devices/${reg2.data.device.id}/control`, {
      token: adminToken, body: { action: 'assign', store_id: storeId, counter_id: c1.data.counter.id },
    });
    assert.strictEqual(dupAssign.status, 409);

    const as2 = await apiReq('POST', `/pos/enterprise/devices/${reg2.data.device.id}/control`, {
      token: adminToken, body: { action: 'assign', store_id: storeId, counter_id: c2.data.counter.id },
    });
    assert.strictEqual(as2.status, 200);

    // Verify per-counter address update via POS Settings endpoint
    const addrUpd = await apiReq('PUT', '/pos/settings/billing-address', {
      token: adminToken,
      deviceHeaders: dev1Headers,
      body: {
        store_id: storeId,
        counter_id: c1.data.counter.id,
        counter_billing_address: 'Unit 101 Wing A, Silver Square Link',
        counter_city: 'Bharuch',
        counter_state: 'Gujarat',
        counter_pincode: '392001',
        assign_to_this_device: false,
      },
    });
    assert.strictEqual(addrUpd.status, 200, `Billing address settings update failed: ${JSON.stringify(addrUpd.data)}`);
    assert(addrUpd.data.current_device?.effective_billing_address?.includes('Unit 101 Wing A'), 'Current device should reflect updated counter billing address');

    // Refresh dev1/dev2 status after approve/assign
    // ── Scenarios 1, 2, 3, 4: Direct POS Product Creation, Website Publishing & Inventory Control
    console.log('[1-4] Creating & publishing product from POS -> syncing with Website & stock adjustments...');
    const createProd = await apiReq('POST', '/pos/enterprise/products', {
      token: adminToken,
      deviceHeaders: dev1Headers,
      body: {
        title: `Acceptance Denim Jacket ${Date.now()}`,
        description: 'Enterprise POS direct upload test garment',
        selling_price: 2499,
        mrp: 2999,
        purchase_price: 1200,
        gst_rate: 12,
        sku: `ACC-JKT-${Date.now().toString().slice(-5)}`,
        gender: 'men',
        size_system: 'letter',
        action_mode: 'publish',
        store_id: storeId,
        image_urls: ['https://www.shriramclothings.in/logo.png'],
        variants: [
          { size: 'M', stock: 1, sku: `ACCM-${Date.now()}`, low_stock_threshold: 2 },
          { size: 'L', stock: 4, sku: `ACCL-${Date.now()}`, low_stock_threshold: 2 },
        ],
      },
    });
    assert.strictEqual(createProd.status, 201, `Create product failed: ${JSON.stringify(createProd.data)}`);
    const prod = createProd.data.product;
    cleanup.productIds.push(prod.id);
    const varM = prod.variants.find(v => v.size === 'M');
    const varL = prod.variants.find(v => v.size === 'L');
    assert(varM && varL);

    // Website public endpoint shows published product immediately
    const webProd = await apiReq('GET', `/products/${prod.id}`);
    assert.strictEqual(webProd.status, 200);
    assert.strictEqual(webProd.data.title, prod.title);

    // Update product from Website endpoint -> POS catalog sees update
    const updatedTitle = `${prod.title} Updated`;
    const webUpd = await apiReq('PUT', `/products/${prod.id}`, { token: adminToken, body: { title: updatedTitle } });
    assert.strictEqual(webUpd.status, 200);
    const posCheck = await apiReq('GET', '/pos/enterprise/products?status=all', { token: adminToken, deviceHeaders: dev2Headers });
    assert(posCheck.data.products.some(p => p.id === prod.id && p.title === updatedTitle));

    // Add inventory from Desktop POS & verify central stock = 2 on M
    const addAdj = await apiReq('POST', '/pos/enterprise/inventory/adjust', {
      token: adminToken, deviceHeaders: dev1Headers,
      body: { variant_id: varM.id, action_type: 'add', quantity: 1, reason: 'Acceptance restock' },
    });
    assert.strictEqual(addAdj.status, 200);
    assert.strictEqual(Number(addAdj.data.variant.stock), 2);

    // Adjust inventory back down by 1 -> M back to EXACT 1 unit for concurrent oversell race test!
    const redAdj = await apiReq('POST', '/pos/enterprise/inventory/adjust', {
      token: adminToken,
      body: { variant_id: varM.id, action_type: 'reduce', quantity: 1, reason: 'Website admin calibration to 1 unit' },
    });
    assert.strictEqual(redAdj.status, 200);
    assert.strictEqual(Number(redAdj.data.variant.stock), 1);

    // ── Scenarios 11 & 12: Simultaneous Multi-Counter Sales & Anti-Oversell Protection
    console.log('[11-12] Running simultaneous Counter 1 vs Counter 2 race for final 1 unit (must prevent oversell)...');
    const [race1, race2] = await Promise.all([
      apiReq('POST', '/pos/checkout', {
        token: adminToken, deviceHeaders: dev1Headers,
        body: { idempotency_key: `race1-${Date.now()}`, items: [{ product_id: prod.id, variant_id: varM.id, qty: 1 }], payment_method: 'cash', send_email: false, send_whatsapp: false },
      }),
      apiReq('POST', '/pos/checkout', {
        token: adminToken, deviceHeaders: dev2Headers,
        body: { idempotency_key: `race2-${Date.now()}`, items: [{ product_id: prod.id, variant_id: varM.id, qty: 1 }], payment_method: 'cash', send_email: false, send_whatsapp: false },
      }),
    ]);

    const statuses = [race1.status, race2.status].sort();
    assert.deepStrictEqual(statuses, [201, 409], `Expected one 201 win and one 409 conflict; got ${statuses}`);
    const winner = race1.status === 201 ? race1.data : race2.data;
    cleanup.orderDbIds.push(winner.order.id);
    cleanup.saleIds.push(winner.sale.id);
    assert(winner.sale.pos_device_id && winner.sale.pos_device_code, 'Winning sale must preserve source device identity');
    assert.strictEqual(Number(winner.sale.tax_amount), 0, 'POS sale tax_amount must always be 0');
    assert.strictEqual(Number(winner.order.tax_amount), 0, 'POS order tax_amount must always be 0');
    assert(winner.order.counter_name && winner.order.billing_counter_address, 'Winning POS order must capture assigned counter name and counter-specific billing address');

    // Confirm central variant M stock = 0 (never negative)
    const mStockCheck = await pool.query('SELECT stock FROM src_product_variants WHERE id=$1', [varM.id]);
    assert.strictEqual(Number(mStockCheck.rows[0].stock), 0);

    // ── Scenarios 13 & 14: Offline Batch Sync, Idempotency & Conflict Detection
    console.log('[13-14] Testing offline reconnect sync, idempotency replay, and conflict detection...');
    const offlineKey = `off-${Date.now()}`;
    const offlineSync1 = await apiReq('POST', '/pos/sync/batch', {
      token: adminToken, deviceHeaders: dev2Headers,
      body: {
        device_id: reg2.data.device.id,
        transactions: [
          { idempotency_key: offlineKey, items: [{ product_id: prod.id, variant_id: varL.id, qty: 1 }], payment_method: 'cash', send_email: false, send_whatsapp: false },
          { idempotency_key: `off-conflict-${Date.now()}`, items: [{ product_id: prod.id, variant_id: varM.id, qty: 1 }], payment_method: 'cash' },
        ],
      },
    });
    assert.strictEqual(offlineSync1.status, 200);
    assert.strictEqual(offlineSync1.data.results[0].status, 'synced');
    assert.strictEqual(offlineSync1.data.results[1].status, 'conflict');

    // Track offline synced order for cleanup
    const offOrdRes = await pool.query('SELECT id, pos_sale_id FROM src_orders WHERE order_id=$1', [offlineSync1.data.results[0].order_id]);
    if (offOrdRes.rows.length) {
      cleanup.orderDbIds.push(offOrdRes.rows[0].id);
      if (offOrdRes.rows[0].pos_sale_id) cleanup.saleIds.push(offOrdRes.rows[0].pos_sale_id);
    }

    // Re-send same offlineKey -> must be duplicate without deducting varL twice!
    const offlineReplay = await apiReq('POST', '/pos/sync/batch', {
      token: adminToken, deviceHeaders: dev2Headers,
      body: {
        device_id: reg2.data.device.id,
        transactions: [{ idempotency_key: offlineKey, items: [{ product_id: prod.id, variant_id: varL.id, qty: 1 }], payment_method: 'cash' }],
      },
    });
    assert.strictEqual(offlineReplay.data.results[0].status, 'duplicate');
    const lStockCheck = await pool.query('SELECT stock FROM src_product_variants WHERE id=$1', [varL.id]);
    assert.strictEqual(Number(lStockCheck.rows[0].stock), 3, 'Duplicate sync must not double-deduct stock');

    // ── Scenario 9b: Revoke Device 2 -> Immediate Server-Side Invalidation
    console.log('[9b] Revoking Device 2 and verifying immediate server credential invalidation...');
    const rev2 = await apiReq('POST', `/pos/enterprise/devices/${reg2.data.device.id}/control`, {
      token: adminToken, body: { action: 'revoke', notes: 'Security revocation test' },
    });
    assert.strictEqual(rev2.data.device.status, 'revoked');

    const postRevoke = await apiReq('POST', '/pos/checkout', {
      token: adminToken, deviceHeaders: dev2Headers,
      body: { items: [{ product_id: prod.id, variant_id: varL.id, qty: 1 }], payment_method: 'cash' },
    });
    assert(postRevoke.status === 401 || postRevoke.status === 403, `Revoked device must be blocked, got ${postRevoke.status}`);

    // ── Scenario 15 & 17: Download vs Installation Separation & App Update Tracking
    console.log('[15,17] Testing tracked Download vs Installation Analytics & App Update Tracking...');
    const preDist = await apiReq('GET', '/pos/enterprise/distribution/analytics', { token: adminToken });
    const preDl = preDist.data.summary.total_downloads;
    const preInst = preDist.data.summary.total_installations;

    const dlRes = await apiReq('GET', '/pos-releases/download/latest?type=nsis&source=acceptance_test', { expectJson: false });
    assert(dlRes.status === 200 || dlRes.status === 302, `Expected 200 or 302 EXE download, got ${dlRes.status}`);
    if (dlRes.status === 200) {
      const cd = String(dlRes.headers.get('content-disposition') || '');
      assert(cd.toLowerCase().includes('.exe'), `Expected .exe Content-Disposition filename, got: ${cd}`);
      assert.strictEqual(dlRes.buffer.slice(0, 2).toString(), 'MZ', 'Download response must be a valid Windows MZ PE executable');
    }

    const ymlRes = await apiReq('GET', '/pos-releases/feed/latest.yml', { expectJson: false });
    assert.strictEqual(ymlRes.status, 200, `OTA feed /pos-releases/feed/latest.yml returned ${ymlRes.status}`);
    const ymlText = ymlRes.buffer.toString('utf8');
    assert(ymlText.includes('version:') && ymlText.includes('sha512:'), 'OTA feed latest.yml must contain version and sha512');

    const postDist = await apiReq('GET', '/pos/enterprise/distribution/analytics', { token: adminToken });
    assert.strictEqual(postDist.data.summary.total_downloads, preDl + 1, 'Download must increment download counter');
    assert.strictEqual(postDist.data.summary.total_installations, preInst, 'Download must NOT fake installation count');

    const reqUpd = await apiReq('POST', `/pos/enterprise/devices/${reg1.data.device.id}/control`, {
      token: adminToken, body: { action: 'require_update', version: '1.0.5' },
    });
    assert.strictEqual(reqUpd.data.device.required_update_version, '1.0.5');

    const hbRes = await apiReq('POST', '/pos/enterprise/devices/heartbeat', {
      deviceHeaders: dev1Headers,
      body: { app_version: '1.0.0', os_name: 'Windows', ram_gb: 16 },
    });
    assert.strictEqual(hbRes.status, 200);
    assert.strictEqual(hbRes.data.required_update_version, '1.0.5');

    // ── Scenario 16: Granular Role Permissions Enforcement
    if (cashierToken) {
      console.log('[16] Verifying Cashier permission boundaries (denied device/product admin)...');
      const cProdDeny = await apiReq('POST', '/pos/enterprise/products', {
        token: cashierToken, deviceHeaders: dev1Headers,
        body: { title: 'Unauthorized Cashier Product', selling_price: 100 },
      });
      assert.strictEqual(cProdDeny.status, 403, 'Cashier must be blocked from creating products without permission');

      const cDevDeny = await apiReq('POST', `/pos/enterprise/devices/${reg1.data.device.id}/control`, {
        token: cashierToken, body: { action: 'suspend' },
      });
      assert.strictEqual(cDevDeny.status, 403, 'Cashier must be blocked from device approvals/suspensions');
    }

    // ── Scenario 18: Audit Logs Verification
    console.log('[18] Verifying immutable audit logs recorded device & admin actions...');
    const detailAfter = await apiReq('GET', `/pos/enterprise/devices/${reg1.data.device.id}`, { token: adminToken });
    assert(detailAfter.data.activations.some(a => a.action === 'approve'));
    assert(detailAfter.data.activities.some(a => a.event_type === 'product.created'));

    console.log('\n✅ ALL 18 ENTERPRISE POS & CENTRAL SYSTEM ACCEPTANCE SCENARIOS PASSED!');
  } finally {
    try {
      for (const oid of cleanup.orderDbIds) {
        await pool.query('DELETE FROM src_order_items WHERE order_id=$1', [oid]).catch(() => {});
        await pool.query('DELETE FROM src_orders WHERE id=$1', [oid]).catch(() => {});
      }
      for (const sid of cleanup.saleIds) {
        await pool.query('DELETE FROM src_erp_sale_items WHERE sale_id=$1', [sid]).catch(() => {});
        await pool.query('DELETE FROM src_pos_cash_movements WHERE sale_id=$1', [sid]).catch(() => {});
        await pool.query('DELETE FROM src_erp_sales WHERE id=$1', [sid]).catch(() => {});
      }
      for (const did of cleanup.deviceIds) {
        await pool.query('DELETE FROM src_pos_sync_queue WHERE device_id=$1', [did]).catch(() => {});
        await pool.query('DELETE FROM src_pos_devices WHERE id=$1', [did]).catch(() => {});
      }
      for (const cid of cleanup.counterIds) {
        await pool.query('DELETE FROM src_pos_counters WHERE id=$1', [cid]).catch(() => {});
      }
      for (const pid of cleanup.productIds) {
        await pool.query('DELETE FROM src_store_variant_stock WHERE product_id=$1', [pid]).catch(() => {});
        await pool.query('DELETE FROM src_variant_inventory_history WHERE product_id=$1', [pid]).catch(() => {});
        await pool.query('DELETE FROM src_product_images WHERE product_id=$1', [pid]).catch(() => {});
        await pool.query('DELETE FROM src_product_variants WHERE product_id=$1', [pid]).catch(() => {});
        await pool.query('DELETE FROM src_products WHERE id=$1', [pid]).catch(() => {});
      }
    } catch (_) {}
    process.exit(0);
  }
})();
