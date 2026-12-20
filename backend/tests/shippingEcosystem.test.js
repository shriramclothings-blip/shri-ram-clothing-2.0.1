/**
 * End-to-End Integration Test Suite:
 * Centralized Shipping, Verification, Barcode Picking, Multi-Package Packing,
 * 4-Code & 50x25 Mini Label Engine, PDF Generation, Print Queue, POS Sync & Security.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');

const BASE = `http://localhost:${process.env.PORT || 5000}/api`;

async function req(method, path, { token, body, headers = {}, binary = false } = {}) {
  const hdrs = { 'Content-Type': 'application/json', ...headers };
  if (token) hdrs.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: hdrs,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (binary) {
    const buf = Buffer.from(await res.arrayBuffer());
    return { status: res.status, buffer: buf, headers: res.headers };
  }
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

(async () => {
  let token = null;
  let adminUser = null;
  let createdProductId = null;
  let createdOrderDbId = null;
  let createdOrderCode = null;
  const testDeviceCode = `SRC-POS-TESTPRINT`;
  let prevAutoPrintSettings = null;

  try {
    console.log('1. Authenticating active admin user & snapping shipping settings...');
    const uRes = await pool.query(`SELECT id, name, email, role FROM src_users WHERE role IN ('super_admin','admin') AND is_banned=FALSE LIMIT 1`);
    assert(uRes.rows.length > 0, 'Active admin user required');
    adminUser = uRes.rows[0];
    token = jwt.sign({ id: adminUser.id, role: adminUser.role }, process.env.JWT_SECRET, { expiresIn: '2h' });

    const setRes = await req('GET', '/shipping/settings', { token });
    assert.strictEqual(setRes.status, 200);
    prevAutoPrintSettings = setRes.data.settings;

    // Register a synthetic POS printer profile for automatic & manual print tests
    const prReg = await req('POST', '/shipping/printers/register', {
      token,
      body: {
        device_code: testDeviceCode,
        printers: [{
          printer_name: 'TSC TE244 Shipping Thermal',
          profile_name: 'Test Standard Profile',
          supported_presets: ['small_100x75', 'standard_100x150', 'large_150x100', 'xl_150x200', 'mini_50x25'],
          default_for_presets: ['standard_100x150'],
          is_default: true,
          status: 'online',
        }],
      },
    });
    assert.strictEqual(prReg.status, 200);

    // Ensure auto-print is active on package_packed
    await req('PUT', '/shipping/settings', {
      token,
      body: { auto_print_enabled: true, auto_print_trigger: 'package_packed', require_complete_info: true },
    });

    console.log('2. Creating test product & placing customer website order...');
    const prodRes = await req('POST', '/products', {
      token,
      body: {
        title: '__TEST_SHIPPING_COTTON_SHIRT__',
        price: 1499,
        gender: 'men',
        size_system: 'letter',
        status: 'approved',
        colours: [{ color_name: 'Navy Blue', color_hex: '#1E3A5F', is_default: true, selected_sizes: ['L'] }],
        image_urls: ['https://res.cloudinary.com/demo/image/upload/v1/sample.jpg'],
        variants: [{ color: 'Navy Blue', color_hex: '#1E3A5F', size: 'L', stock: 10, selling_price: 1499, is_available: true }],
      },
    });
    assert.strictEqual(prodRes.status, 201);
    createdProductId = prodRes.data.id;
    const prodDetail = await req('GET', `/products/${createdProductId}`, { token });
    const variant = prodDetail.data.variants[0];

    const ordRes = await req('POST', '/orders', {
      token,
      body: {
        items: [{ product_id: createdProductId, variant_id: variant.id, quantity: 2 }],
        subtotal: 2998,
        total: 2998,
        payment_method: 'cod',
        full_name: 'Aarav Patel',
        mobile: '9898112233',
        email: 'aarav.ship.test@example.com',
        address: '42 Textile Market Road',
        city: 'Bharuch',
        state: 'Gujarat',
        pincode: '392001',
      },
    });
    assert.strictEqual(ordRes.status, 201);
    createdOrderDbId = ordRes.data.order.id;
    createdOrderCode = ordRes.data.order.order_id;

    console.log('3. Verifying Order appears in Centralized Shipping Orders & Verifying Order...');
    const shipOrdList = await req('GET', `/shipping/orders?search=${encodeURIComponent(createdOrderCode)}`, { token });
    assert.strictEqual(shipOrdList.status, 200);
    assert((shipOrdList.data.orders || []).some((o) => o.id === createdOrderDbId));

    const verifyRes = await req('POST', `/shipping/orders/${createdOrderDbId}/verify`, {
      token,
      body: { verification_status: 'verified', verification_notes: 'PIN & phone verified' },
    });
    assert.strictEqual(verifyRes.status, 200, `Verify failed: ${JSON.stringify(verifyRes.data)}`);
    assert.strictEqual(verifyRes.data.order.verification_status, 'verified');

    console.log('4. Testing Barcode Picking Verification (must reject wrong product, accept valid SKU/barcode)...');
    const wrongScan = await req('POST', `/shipping/orders/${createdOrderDbId}/picking/scan`, {
      token,
      body: { scanned_code: 'WRONG-SKU-999999' },
    });
    assert.strictEqual(wrongScan.status, 400);
    assert.strictEqual(wrongScan.data.code, 'WRONG_PRODUCT_SCANNED');

    const pick1 = await req('POST', `/shipping/orders/${createdOrderDbId}/picking/scan`, {
      token,
      body: { scanned_code: variant.barcode },
    });
    assert.strictEqual(pick1.status, 200);
    const pick2 = await req('POST', `/shipping/orders/${createdOrderDbId}/picking/scan`, {
      token,
      body: { scanned_code: variant.sku },
    });
    assert.strictEqual(pick2.status, 200);
    assert.strictEqual(pick2.data.all_picked, true);

    console.log('5. Creating Multi-Packages (Package 1 of 2 & Package 2 of 2) + Auto-Print on Pack...');
    const pkg1 = await req('POST', `/shipping/orders/${createdOrderDbId}/packages`, {
      token,
      body: { weight_kg: 0.45, length_cm: 24, width_cm: 18, height_cm: 5, box_type: 'Box A', mark_packed: true, generate_label: true },
    });
    assert.strictEqual(pkg1.status, 201);
    assert.strictEqual(pkg1.data.package.package_number, 1);
    assert.strictEqual(pkg1.data.auto_print.triggered, true, 'Auto-print trigger package_packed must fire');
    const autoJobId = pkg1.data.auto_print.job.id;

    const pkg2 = await req('POST', `/shipping/orders/${createdOrderDbId}/packages`, {
      token,
      body: { weight_kg: 0.55, length_cm: 28, width_cm: 22, height_cm: 8, box_type: 'Box B', mark_packed: true, generate_label: true },
    });
    assert.strictEqual(pkg2.status, 201);
    assert.strictEqual(pkg2.data.package.package_number, 2);
    assert.strictEqual(pkg2.data.package.total_packages, 2);

    console.log('6. Validating All 5 Presets, 4-Code Large Label, 1-QR Mini 50x25mm, PDF & Secure QR PII Guard...');
    const presetsToTest = [
      { preset_code: 'standard_100x150', template_key: 'standard_ecommerce', expectMini: false },
      { preset_code: 'large_150x100', template_key: 'warehouse_shipping', expectMini: false },
      { preset_code: 'small_100x75', template_key: 'compact_shipping', expectMini: false },
      { preset_code: 'xl_150x200', template_key: 'advanced_fulfilment', expectMini: false },
      { preset_code: 'mini_50x25', template_key: 'mini_qr_50x25', expectMini: true },
    ];
    const generatedLabelIds = [];
    let pkgQrToken = null;

    for (const p of presetsToTest) {
      const gen = await req('POST', '/shipping/labels/generate', {
        token,
        body: {
          order_id: createdOrderDbId,
          package_id: pkg1.data.package.id,
          preset_code: p.preset_code,
          template_key: p.template_key,
        },
      });
      assert.strictEqual(gen.status, 201);
      generatedLabelIds.push(gen.data.label.id);
      if (!pkgQrToken) pkgQrToken = gen.data.label.secure_package_token;

      const ren = await req('GET', `/shipping/labels/${gen.data.label.id}/render`, { token });
      assert.strictEqual(ren.status, 200);
      const html = ren.data.html || '';
      const svgCount = (html.match(/<svg\b/gi) || []).length;

      if (p.expectMini) {
        assert.strictEqual(svgCount, 1, `Mini 50x25 label must have EXACTLY 1 QR SVG, got ${svgCount}`);
        assert(!html.includes('INVOICE BARCODE'), 'Mini label must not contain large barcode header');
      } else {
        // Without AWB assigned: 1 Invoice Barcode SVG + 2 QR SVGs = 3 SVGs + "AWB PENDING ASSIGNMENT" indicator
        assert(svgCount >= 3, `Large label ${p.preset_code} must render Invoice Barcode + Product QR + Invoice QR (got ${svgCount} SVGs)`);
        assert(html.includes('AWB PENDING ASSIGNMENT'), 'Unassigned AWB must display honest pending status instead of fake AWB');
      }
    }

    // Security check on QR endpoint: unauthenticated hit must expose NO phone/address
    const anonQr = await req('GET', `/shipping/scan/pkg/${pkgQrToken}`);
    assert.strictEqual(anonQr.status, 200);
    assert.strictEqual(anonQr.data.verified_brand, 'SHRI RAM CLOTHINGS');
    assert(!anonQr.data.contents && !JSON.stringify(anonQr.data).includes('9898112233'), 'Public QR scan MUST NOT expose PII or unrestricted contents');

    const staffQr = await req('GET', `/shipping/scan/pkg/${pkgQrToken}`, { token });
    assert.strictEqual(staffQr.status, 200);
    assert(Array.isArray(staffQr.data.contents) && staffQr.data.contents.length > 0, 'Authenticated staff QR scan must return verified contents');

    // PDF + Bulk PDF
    const singlePdf = await req('GET', `/shipping/labels/${generatedLabelIds[0]}/pdf`, { token, binary: true });
    assert.strictEqual(singlePdf.status, 200);
    assert.strictEqual(singlePdf.buffer.slice(0, 4).toString(), '%PDF');

    const bulkPdf = await req('POST', '/shipping/labels/bulk-pdf', {
      token,
      body: { label_ids: generatedLabelIds },
      binary: true,
    });
    assert.strictEqual(bulkPdf.status, 200);
    assert.strictEqual(bulkPdf.buffer.slice(0, 4).toString(), '%PDF');

    console.log('7. Testing Desktop POS Pending Job Pull, Failure/Retry Lifecycle, Print Ack & Bulk Partial Tolerance...');
    const pullRes = await req('GET', `/shipping/print-jobs/pending-for-device?device_code=${testDeviceCode}`, { token });
    assert.strictEqual(pullRes.status, 200);
    assert((pullRes.data.jobs || []).some((j) => j.id === autoJobId && j.html), 'POS must receive pending print job + HTML');

    // Simulate printer disconnected failure -> retry -> printed confirmation
    const failAck = await req('POST', `/shipping/print-jobs/${autoJobId}/ack`, {
      token,
      body: { status: 'failed', confirmation_level: 'printer_disconnected', error_message: 'Printer cable unplugged' },
    });
    assert.strictEqual(failAck.status, 200);
    assert.strictEqual(failAck.data.job.status, 'failed');

    const retryRes = await req('POST', `/shipping/print-jobs/${autoJobId}/retry`, { token });
    assert.strictEqual(retryRes.status, 200);
    assert.strictEqual(retryRes.data.job.status, 'queued');

    const okAck = await req('POST', `/shipping/print-jobs/${autoJobId}/ack`, {
      token,
      body: { status: 'printed', confirmation_level: 'spool_confirmed', printer_name: 'TSC TE244 Shipping Thermal' },
    });
    assert.strictEqual(okAck.status, 200);
    assert.strictEqual(okAck.data.job.status, 'printed');

    // Bulk enqueue with 1 valid + 1 nonexistent label -> must succeed cleanly without halting batch
    const bulkPrintRes = await req('POST', '/shipping/print-jobs/bulk-enqueue', {
      token,
      body: { label_ids: [generatedLabelIds[1], 99999999], device_code: testDeviceCode },
    });
    assert.strictEqual(bulkPrintRes.status, 200);
    assert.strictEqual(bulkPrintRes.data.queued, 1);
    assert.strictEqual(bulkPrintRes.data.failed, 1);

    console.log('8. Verifying Dispatch Stage & Centralized Dashboard...');
    const dispRes = await req('POST', `/shipping/orders/${createdOrderDbId}/dispatch`, {
      token,
      body: { stage: 'ready_for_dispatch', courier_name: 'Delhivery Express' },
    });
    assert.strictEqual(dispRes.status, 200);

    const dashRes = await req('GET', '/shipping/dashboard', { token });
    assert.strictEqual(dashRes.status, 200);
    assert(dashRes.data.data.orders.ready_for_dispatch >= 1);

    const printersRes = await req('GET', '/shipping/printers', { token });
    assert.strictEqual(printersRes.status, 200);
    assert(Array.isArray(printersRes.data.printers));

    const histRes = await req('GET', '/shipping/print-history', { token });
    assert.strictEqual(histRes.status, 200);
    assert((histRes.data.history || []).length >= 1);

    console.log('\n✅ ALL SHIPPING, LABEL ENGINE, POS PRINT QUEUE & PORTAL WORKFLOW TESTS PASSED!');
  } catch (err) {
    console.error('\n❌ TEST FAILED:', err);
    process.exitCode = 1;
  } finally {
    try {
      if (prevAutoPrintSettings) {
        await req('PUT', '/shipping/settings', {
          token,
          body: {
            auto_print_enabled: prevAutoPrintSettings.auto_print_enabled,
            auto_print_trigger: prevAutoPrintSettings.auto_print_trigger,
          },
        }).catch(() => {});
      }
      await pool.query('DELETE FROM src_printer_configurations WHERE device_code = $1', [testDeviceCode]).catch(() => {});
      if (createdOrderDbId) {
        await pool.query('DELETE FROM src_invoices WHERE order_id = $1', [createdOrderCode]).catch(() => {});
        await pool.query('DELETE FROM src_orders WHERE id = $1', [createdOrderDbId]).catch(() => {});
      }
      if (createdProductId) {
        await pool.query('DELETE FROM src_erp_inventory_items WHERE product_id = $1', [createdProductId]).catch(() => {});
        await pool.query('DELETE FROM src_products WHERE id = $1', [createdProductId]).catch(() => {});
      }
      console.log('   Cleaned up synthetic shipping test records.');
    } finally {
      process.exit(process.exitCode || 0);
    }
  }
})();
