/**
 * End-to-End Integration Test Suite:
 * Multi-Colour & Size Product Variants, Per-Colour Images, Barcode Protection,
 * Storefront Filters, Online Cart/Order/Invoice, & Desktop POS Sync.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const assert = require('assert');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { generateInvoicePDF } = require('../services/invoiceGenerator');

const BASE = `http://localhost:${process.env.PORT || 5000}/api`;

async function req(method, path, { token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

(async () => {
  let token = null;
  let adminUser = null;
  let createdProductId = null;
  let createdProductCode = null;
  const createdOrderIds = [];
  const createdOrderDbIds = [];
  let savedWhiteImgUrl = 'https://res.cloudinary.com/demo/image/upload/v1/white-test-shirt.jpg';
  let savedBlackImgUrl = 'https://res.cloudinary.com/demo/image/upload/v1/black-test-shirt.jpg';

  try {
    console.log('1. Authenticating active super_admin test user...');
    const uRes = await pool.query(
      `SELECT id, name, email, role, business_id FROM src_users WHERE role IN ('super_admin','admin') AND is_banned=FALSE LIMIT 1`
    );
    assert(uRes.rows.length > 0, 'Active admin user required in src_users');
    adminUser = uRes.rows[0];
    token = jwt.sign({ id: adminUser.id, role: adminUser.role }, process.env.JWT_SECRET, { expiresIn: '2h' });
    console.log(`   Authenticated as ${adminUser.email}`);

    console.log('2. Creating multi-colour shirt with independent sizes, per-colour images & variant pricing...');
    const createRes = await req('POST', '/products', {
      token,
      body: {
        title: '__TEST_COLOUR_VARIANT_SHIRT__',
        description: 'Automated multi-colour verification shirt',
        price: 1299,
        discount_percent: 0,
        gender: 'men',
        size_system: 'letter',
        fit_type: 'Regular Fit',
        status: 'approved',
        colours: [
          { color_name: 'Black', color_hex: '#111827', is_default: true, selected_sizes: ['M', 'L'] },
          { color_name: 'White', color_hex: '#F9FAFB', is_default: false, selected_sizes: ['L', 'XL'] },
        ],
        image_urls: [savedBlackImgUrl, savedWhiteImgUrl],
        image_meta: [
          { color_name: 'Black', color_hex: '#111827', is_primary: true, display_order: 0 },
          { color_name: 'White', color_hex: '#F9FAFB', is_primary: true, display_order: 1 },
        ],
        variants: [
          { color: 'Black', color_hex: '#111827', size: 'M', stock: 10, selling_price: 1299, mrp: 1599, is_available: true },
          { color: 'Black', color_hex: '#111827', size: 'L', stock: 8, selling_price: 1299, mrp: 1599, is_available: true },
          { color: 'White', color_hex: '#F9FAFB', size: 'L', stock: 6, selling_price: 1299, mrp: 1599, is_available: true },
          { color: 'White', color_hex: '#F9FAFB', size: 'XL', stock: 5, selling_price: 1499, mrp: 1799, is_available: true },
        ],
      },
    });
    assert.strictEqual(createRes.status, 201, `Create product failed: ${JSON.stringify(createRes.data)}`);
    createdProductId = createRes.data.id;
    createdProductCode = createRes.data.product_code;
    assert(createdProductId && createdProductCode, 'Created product must have id and product_code');

    console.log('3. Fetching product detail & verifying colours, per-colour images, SKUs, and unique barcodes...');
    const detailRes = await req('GET', `/products/${createdProductCode}`, { token });
    assert.strictEqual(detailRes.status, 200);
    const prod = detailRes.data;
    assert.strictEqual(prod.colours.length, 2, 'Should have 2 product colours');
    assert(prod.images_by_color?.Black?.length >= 1, 'Black colour gallery must exist');
    assert(prod.images_by_color?.White?.length >= 1, 'White colour gallery must exist');
    assert.strictEqual(prod.images_by_color.Black[0].image_url, savedBlackImgUrl);
    assert.strictEqual(prod.images_by_color.White[0].image_url, savedWhiteImgUrl);

    assert.strictEqual(prod.variants.length, 4, 'Should have 4 Colour×Size variants');
    const blackM = prod.variants.find((v) => v.color === 'Black' && v.size === 'M');
    const blackL = prod.variants.find((v) => v.color === 'Black' && v.size === 'L');
    const whiteL = prod.variants.find((v) => v.color === 'White' && v.size === 'L');
    const whiteXL = prod.variants.find((v) => v.color === 'White' && v.size === 'XL');
    assert(blackM && blackL && whiteL && whiteXL, 'All 4 expected colour×size variants must exist');
    assert.strictEqual(Number(whiteXL.selling_price), 1499, 'Variant-specific selling_price must be preserved');

    const barcodes = new Set(prod.variants.map((v) => v.barcode));
    const skus = new Set(prod.variants.map((v) => v.sku));
    assert.strictEqual(barcodes.size, 4, 'All 4 variants must have unique barcodes');
    assert.strictEqual(skus.size, 4, 'All 4 variants must have unique SKUs');

    console.log('4. Verifying existing barcode preservation & 409 conflict guard...');
    const origBlackMBarcode = blackM.barcode;
    const preserveUpdateRes = await req('PUT', `/admin/products/${createdProductId}`, {
      token,
      body: {
        title: '__TEST_COLOUR_VARIANT_SHIRT__',
        price: 1299,
        variants: prod.variants.map((v) => ({
          id: v.id,
          color: v.color,
          color_hex: v.color_hex,
          size: v.size,
          stock: v.id === blackM.id ? 12 : v.stock,
          is_available: true,
        })),
      },
    });
    assert.strictEqual(preserveUpdateRes.status, 200, `Preserve update failed: ${JSON.stringify(preserveUpdateRes.data)}`);
    const afterPreserve = preserveUpdateRes.data.variants.find((v) => v.id === blackM.id);
    assert.strictEqual(afterPreserve.barcode, origBlackMBarcode, 'Update MUST preserve existing variant barcode');

    // Attempt to assign White L barcode onto Black L -> must return 409 BARCODE_CONFLICT
    const conflictRes = await req('PUT', `/admin/products/${createdProductId}`, {
      token,
      body: {
        title: '__TEST_COLOUR_VARIANT_SHIRT__',
        price: 1299,
        variants: prod.variants.map((v) =>
          v.id === blackL.id
            ? { id: v.id, color: v.color, size: v.size, barcode: whiteL.barcode, stock: v.stock }
            : { id: v.id, color: v.color, size: v.size, barcode: v.barcode, stock: v.stock }
        ),
      },
    });
    assert.strictEqual(conflictRes.status, 409, `Duplicate barcode must return 409, got ${conflictRes.status}`);
    assert.strictEqual(conflictRes.data.code, 'BARCODE_CONFLICT');

    console.log('5. Verifying Storefront Colour + Size filters (/api/products)...');
    const filterBlackM = await req('GET', `/products?search=${encodeURIComponent('__TEST_COLOUR_VARIANT_SHIRT__')}&color=Black&size=M`, { token });
    assert.strictEqual(filterBlackM.status, 200);
    assert((filterBlackM.data.products || []).some((p) => p.id === createdProductId), 'Product should match Black + M filter');

    const filterWhiteM = await req('GET', `/products?search=${encodeURIComponent('__TEST_COLOUR_VARIANT_SHIRT__')}&color=White&size=M`, { token });
    assert.strictEqual(filterWhiteM.status, 200);
    assert(!(filterWhiteM.data.products || []).some((p) => p.id === createdProductId), 'White does not have M, so White + M must exclude product');

    console.log('6. Testing Online Cart & Server-Authoritative Order + PDF Invoice (Black L & White L)...');
    // Clear admin test cart first for clean state
    await pool.query('DELETE FROM src_cart WHERE user_id = $1 AND product_id = $2', [adminUser.id, createdProductId]);

    const addBlackCart = await req('POST', '/cart', {
      token,
      body: { product_id: createdProductId, variant_id: blackL.id, quantity: 1 },
    });
    assert.strictEqual(addBlackCart.status, 200, `Cart add Black L failed: ${JSON.stringify(addBlackCart.data)}`);

    const addWhiteCart = await req('POST', '/cart', {
      token,
      body: { product_id: createdProductId, variant_id: whiteL.id, quantity: 1 },
    });
    assert.strictEqual(addWhiteCart.status, 200, `Cart add White L failed: ${JSON.stringify(addWhiteCart.data)}`);

    const cartRes = await req('GET', '/cart', { token });
    assert.strictEqual(cartRes.status, 200);
    const testCartRows = (cartRes.data || []).filter((c) => c.product_id === createdProductId);
    assert.strictEqual(testCartRows.length, 2, 'Cart must hold two separate rows for Black L and White L');
    const cBlack = testCartRows.find((c) => c.variant_id === blackL.id);
    const cWhite = testCartRows.find((c) => c.variant_id === whiteL.id);
    assert.strictEqual(cBlack.image_url, savedBlackImgUrl, 'Black cart row must resolve Black image');
    assert.strictEqual(cWhite.image_url, savedWhiteImgUrl, 'White cart row must resolve White image');

    // Place online COD order ONLY for Black L x1 via explicit items payload (passing spoofed price: 1 to prove server-authoritative pricing)
    const orderRes = await req('POST', '/orders', {
      token,
      body: {
        items: [{ product_id: createdProductId, variant_id: blackL.id, quantity: 1, price: 1 }],
        subtotal: 1,
        total: 1,
        payment_method: 'cod',
        full_name: 'Test Colour Customer',
        mobile: '9876543210',
        email: 'test-colour@example.com',
        address: 'Test Street 1',
        city: 'Bharuch',
        state: 'Gujarat',
        pincode: '392001',
      },
    });
    assert.strictEqual(orderRes.status, 201, `Online order failed: ${JSON.stringify(orderRes.data)}`);
    assert.strictEqual(Number(orderRes.data.order?.total), 1299, 'Server MUST compute authoritative variant price (1299), ignoring spoofed price');
    const placedOrderId = orderRes.data.order?.order_id;
    const placedOrderDbId = orderRes.data.order?.id;
    if (placedOrderId) createdOrderIds.push(placedOrderId);
    if (placedOrderDbId) createdOrderDbIds.push(placedOrderDbId);

    const checkStocksAfterOnline = await pool.query(
      'SELECT id, stock FROM src_product_variants WHERE id = ANY($1::int[])',
      [[blackL.id, whiteL.id]]
    );
    const stBlackL = checkStocksAfterOnline.rows.find((r) => r.id === blackL.id).stock;
    const stWhiteL = checkStocksAfterOnline.rows.find((r) => r.id === whiteL.id).stock;
    assert.strictEqual(stBlackL, 7, 'Black L stock should drop from 8 -> 7');
    assert.strictEqual(stWhiteL, 6, 'White L sibling colour stock must stay untouched at 6');

    const oiRow = await pool.query('SELECT color, size, sku FROM src_order_items WHERE order_id = $1 LIMIT 1', [placedOrderDbId]);
    assert.strictEqual(oiRow.rows[0].color, 'Black');
    assert.strictEqual(oiRow.rows[0].size, 'L');
    assert.strictEqual(oiRow.rows[0].sku, blackL.sku);

    const invoiceOrder = await req('GET', `/orders/${encodeURIComponent(placedOrderId)}`, { token });
    assert.strictEqual(invoiceOrder.status, 200);
    const { doc, invoiceNumber } = await generateInvoicePDF(placedOrderDbId);
    const pdfBuf = await new Promise((resolve, reject) => {
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);
      doc.end();
    });
    assert(invoiceNumber && Buffer.isBuffer(pdfBuf) && pdfBuf.length > 1000 && pdfBuf.slice(0, 4).toString() === '%PDF', 'Generated invoice PDF must be a valid PDF stream');

    console.log('7. Testing Desktop POS Catalog, Barcode Lookup, POS Sale (White XL variant price), & Return Restock...');
    const catalogRes = await req('GET', '/pos/catalog', { token });
    assert.strictEqual(catalogRes.status, 200);
    const posProd = (catalogRes.data.products || []).find((p) => p.id === createdProductId);
    assert(posProd && posProd.colours?.length === 2, 'POS Catalog must include product colours');

    const lookupRes = await req('GET', `/pos/lookup/${encodeURIComponent(whiteXL.barcode)}`, { token });
    assert.strictEqual(lookupRes.status, 200, `POS barcode lookup failed: ${JSON.stringify(lookupRes.data)}`);
    assert.strictEqual(lookupRes.data.variant.id, whiteXL.id);
    assert.strictEqual(lookupRes.data.variant.color, 'White');
    assert.strictEqual(Number(lookupRes.data.variant.variant_price), 1499, 'POS lookup must expose variant selling price 1499');

    const posCheckoutRes = await req('POST', '/pos/checkout', {
      token,
      body: {
        items: [{ product_id: createdProductId, variant_id: whiteXL.id, qty: 2, discount: 0 }],
        payment_method: 'cash',
        cash_received: 3000,
        customer_name: 'POS Colour Test Customer',
        customer_phone: '9988776655',
        send_email: false,
        send_whatsapp: false,
      },
    });
    assert.strictEqual(posCheckoutRes.status, 201, `POS checkout failed: ${JSON.stringify(posCheckoutRes.data)}`);
    assert.strictEqual(Number(posCheckoutRes.data.order?.total), 2998, 'POS total must honor variant selling_price 1499 × 2 = 2998');
    const posOrderId = posCheckoutRes.data.order?.order_id;
    const posOrderDbId = posCheckoutRes.data.order?.id;
    if (posOrderId) createdOrderIds.push(posOrderId);
    if (posOrderDbId) createdOrderDbIds.push(posOrderDbId);

    const afterPosStock = await pool.query('SELECT stock FROM src_product_variants WHERE id = $1', [whiteXL.id]);
    assert.strictEqual(afterPosStock.rows[0].stock, 3, 'White XL stock must drop from 5 -> 3 after selling 2 units');

    // Return 1 saleable White XL -> stock goes 3 -> 4
    const lookupReturn = await req('GET', `/pos/returns/lookup?q=${encodeURIComponent(posOrderId)}`, { token });
    assert.strictEqual(lookupReturn.status, 200);
    const returnOrderItem = (lookupReturn.data.order?.items || lookupReturn.data.items || []).find((i) => i.variant_id === whiteXL.id);
    assert(returnOrderItem && returnOrderItem.color === 'White' && returnOrderItem.size === 'XL');

    const returnRes = await req('POST', '/pos/returns', {
      token,
      body: {
        order_id: posOrderId,
        refund_method: 'cash',
        reason: 'Automated variant restock test',
        items: [{
          order_item_id: returnOrderItem.id,
          variant_id: whiteXL.id,
          title: returnOrderItem.title,
          unit_price: returnOrderItem.price,
          quantity: 1,
          condition: 'saleable',
        }],
      },
    });
    assert.strictEqual(returnRes.status, 200, `POS return failed: ${JSON.stringify(returnRes.data)}`);
    const afterReturnStock = await pool.query('SELECT stock FROM src_product_variants WHERE id = $1', [whiteXL.id]);
    assert.strictEqual(afterReturnStock.rows[0].stock, 4, 'Saleable return must restock White XL from 3 -> 4');

    console.log('\n✅ ALL COLOUR-SIZE VARIANT & POS END-TO-END TESTS PASSED SUCCESSFULLY!');
  } catch (err) {
    console.error('\n❌ TEST FAILED:', err);
    process.exitCode = 1;
  } finally {
    try {
      if (createdOrderDbIds.length) {
        await pool.query('DELETE FROM src_erp_returns WHERE order_id = ANY($1::int[])', [createdOrderDbIds]).catch(() => {});
        await pool.query('DELETE FROM src_erp_sales WHERE order_id = ANY($1::int[])', [createdOrderDbIds]).catch(() => {});
        await pool.query('DELETE FROM src_invoices WHERE order_id = ANY($1::text[])', [createdOrderIds]).catch(() => {});
        await pool.query('DELETE FROM src_erp_payments WHERE order_id = ANY($1::int[])', [createdOrderDbIds]).catch(() => {});
        await pool.query('DELETE FROM src_orders WHERE id = ANY($1::int[])', [createdOrderDbIds]).catch(() => {});
      }
      if (createdProductId) {
        await pool.query('DELETE FROM src_cart WHERE product_id = $1', [createdProductId]).catch(() => {});
        await pool.query('DELETE FROM src_variant_inventory_history WHERE product_id = $1', [createdProductId]).catch(() => {});
        await pool.query('DELETE FROM src_erp_inventory_items WHERE product_id = $1', [createdProductId]).catch(() => {});
        await pool.query('DELETE FROM src_products WHERE id = $1', [createdProductId]).catch(() => {});
      }
      console.log('   Cleaned up synthetic test product & order records.');
    } catch (cleanErr) {
      console.warn('   Cleanup warning:', cleanErr.message);
    } finally {
      process.exit(process.exitCode || 0);
    }
  }
})();
