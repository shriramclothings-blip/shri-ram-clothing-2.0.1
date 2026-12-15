/**
 * Automated Verification Suite — Shri Ram Clothings Size Management & Size Guide Upgrade
 */

const assert = require('assert');
const path = require('path');
require(path.join(__dirname, '../node_modules/dotenv')).config({ path: path.join(__dirname, '../.env') });

const { pool } = require('../config/db');
const SizeSvc = require('../services/SizeManagementService');

async function run() {
  console.log('1. Testing Category-Based Size Type Auto-Detection...');
  const jeansDetect = SizeSvc.detectSizeConfiguration({ categorySlug: 'jeans', categoryName: 'Jeans', title: 'Slim Fit Blue Denim Jeans' });
  assert.strictEqual(jeansDetect.size_system, 'numerical_waist');
  assert.strictEqual(jeansDetect.garment_group, 'bottomwear');
  assert(jeansDetect.suggested_sizes.includes('32'));

  const trouserDetect = SizeSvc.detectSizeConfiguration({ categorySlug: 'formal-trousers', categoryName: 'Formal Trousers', title: 'Pleated Trouser' });
  assert.strictEqual(trouserDetect.size_system, 'numerical_waist');
  assert.strictEqual(trouserDetect.garment_group, 'bottomwear');

  const teeDetect = SizeSvc.detectSizeConfiguration({ categorySlug: 't-shirts', categoryName: 'T-Shirts', title: 'Cotton Crew Tee' });
  assert.strictEqual(teeDetect.size_system, 'letter');
  assert.strictEqual(teeDetect.garment_group, 'upperwear');
  assert(teeDetect.suggested_sizes.includes('M'));

  const freeDetect = SizeSvc.detectSizeConfiguration({ categorySlug: 'stoles', categoryName: 'Accessories', title: 'Free Size Shawl' });
  assert.strictEqual(freeDetect.size_system, 'custom');

  console.log('2. Testing SKU, Valid EAN-13 Barcode & Variant Sorting...');
  const sku = SizeSvc.generateVariantSku({ id: 99, title: 'Blue Denim Jeans' }, '32');
  assert(sku.endsWith('-32'), `Expected SKU ending -32, got ${sku}`);
  const barcode = SizeSvc.generateVariantBarcode(99, 2);
  assert.strictEqual(barcode.length, 13);
  assert(/^\d{13}$/.test(barcode), 'Barcode must be 13 numeric digits');

  const sortedNum = SizeSvc.sortVariants([{ size: '36' }, { size: '28' }, { size: '32' }, { size: '30' }]);
  assert.deepStrictEqual(sortedNum.map(v => v.size), ['28', '30', '32', '36']);

  const sortedLet = SizeSvc.sortVariants([{ size: 'XL' }, { size: 'S' }, { size: 'XXL' }, { size: 'M' }, { size: 'XS' }]);
  assert.deepStrictEqual(sortedLet.map(v => v.size), ['XS', 'S', 'M', 'XL', 'XXL']);

  console.log('3. Testing Legacy Product Preservation...');
  const legacySys = SizeSvc.resolveProductSizeSystem(
    { size_system: null, category_slug: 'jeans', title: 'Legacy Denim' },
    [{ size: 'M' }, { size: 'L' }]
  );
  assert.strictEqual(legacySys, 'letter', 'Existing letter-sized variants must not break when size_system was unset');

  console.log('4. Testing Size Guide Retrieval & Find Your Size Calculator...');
  const bottomGuide = await SizeSvc.getEffectiveSizeGuide(
    { category_slug: 'jeans', title: 'Stretch Denim Jeans', size_system: 'numerical_waist' },
    [{ size: '30', stock: 8 }, { size: '32', stock: 12 }]
  );
  assert(bottomGuide && bottomGuide.columns.some(c => c.key === 'waist'));

  const waistRec = SizeSvc.recommendSize({
    product: { size_system: 'numerical_waist', category_slug: 'jeans', fit_type: 'Regular Fit' },
    variants: [
      { id: 1, size: '28', stock: 5, is_available: true },
      { id: 2, size: '30', stock: 8, is_available: true },
      { id: 3, size: '32', stock: 12, is_available: true },
      { id: 4, size: '34', stock: 7, is_available: true },
    ],
    sizeGuide: bottomGuide,
    input: { waist: 32, unit: 'in', fit_preference: 'Regular Fit' },
  });
  assert.strictEqual(waistRec.recommended_size, '32');
  assert(waistRec.disclaimer && waistRec.disclaimer.toLowerCase().includes('estimate'));

  const upperRec = SizeSvc.recommendSize({
    product: { size_system: 'letter', category_slug: 't-shirts', fit_type: 'Regular Fit' },
    variants: [
      { id: 11, size: 'S', stock: 4, is_available: true },
      { id: 12, size: 'M', stock: 9, is_available: true },
      { id: 13, size: 'L', stock: 10, is_available: true },
      { id: 14, size: 'XL', stock: 5, is_available: true },
    ],
    input: { chest: 40, unit: 'in', fit_preference: 'Regular Fit' },
  });
  assert(['M', 'L'].includes(upperRec.recommended_size), `Unexpected chest rec: ${upperRec.recommended_size}`);

  console.log('5. Testing Transactional Variant Sync, Availability Disable, & Per-Size Stock Decrement...');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const pRes = await client.query(
      `INSERT INTO src_products (title, description, price, status, gender, size_system, fit_type)
       VALUES ('TEST Blue Denim Jeans', 'Verification jeans', 1999, 'approved', 'men', 'numerical_waist', 'Slim Fit')
       RETURNING *`
    );
    const prod = pRes.rows[0];
    const synced = await SizeSvc.syncProductVariants(client, prod, [
      { size: '28', stock: 5, sku: 'TEST-JN-28', is_available: true },
      { size: '30', stock: 8, sku: 'TEST-JN-30', is_available: true },
      { size: '32', stock: 12, sku: 'TEST-JN-32', is_available: true },
      { size: '34', stock: 7, sku: 'TEST-JN-34', is_available: true },
      { size: '36', stock: 4, sku: 'TEST-JN-36', is_available: false },
    ], { reason: 'test_seed' });

    assert.strictEqual(synced.length, 5);
    const v32 = synced.find(v => v.size === '32');
    const v28 = synced.find(v => v.size === '28');
    const v36 = synced.find(v => v.size === '36');
    assert.strictEqual(v32.sku, 'TEST-JN-32');
    assert.strictEqual(v36.is_available, false);

    // Purchase 2 units of size 32
    const adj = await SizeSvc.adjustVariantStock(client, {
      variantId: v32.id,
      delta: -2,
      reason: 'test_order_placed',
      referenceType: 'order',
      referenceId: 'SRC-TEST-99',
    });
    assert.strictEqual(adj.stock_before, 12);
    assert.strictEqual(adj.stock_after, 10);

    // Ensure sibling variant 28 untouched
    const v28Check = await client.query('SELECT stock FROM src_product_variants WHERE id = $1', [v28.id]);
    assert.strictEqual(Number(v28Check.rows[0].stock), 5);

    // Ensure inventory history logged
    const hist = await client.query('SELECT * FROM src_variant_inventory_history WHERE variant_id = $1', [v32.id]);
    assert(hist.rows.some(h => h.change_qty === -2 && h.reason === 'test_order_placed'));

    await client.query('ROLLBACK');
  } finally {
    client.release();
  }

  console.log('6. Checking Existing Live Database Templates & Guides Seed...');
  const [tplRes, guideRes] = await Promise.all([
    pool.query('SELECT name FROM src_size_templates WHERE is_active = TRUE'),
    pool.query('SELECT name FROM src_size_guides WHERE is_active = TRUE'),
  ]);
  assert(tplRes.rows.length >= 6, `Expected >= 6 seeded templates, got ${tplRes.rows.length}`);
  assert(guideRes.rows.length >= 4, `Expected >= 4 seeded guides, got ${guideRes.rows.length}`);

  console.log('\n✅ ALL SIZE MANAGEMENT AUTOMATED TESTS PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
