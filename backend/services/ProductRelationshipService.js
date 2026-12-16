/**
 * ProductRelationshipService
 * Manages garment role classification, cross-category compatibility rules adapted
 * to the live database categories, and admin-defined manual product pairings.
 */

const { pool } = require('../config/db');

function inferGarmentRole(categorySlug = '', title = '', style = '') {
  const s = `${categorySlug} ${title}`.toLowerCase();
  const st = String(style || '').toLowerCase();

  if (/(blazer|jacket|bomber|suit|tuxedo|nehru|sweater|cardigan|hoodie|sweatshirt)/.test(s)) {
    return 'outerwear';
  }
  if (/(jean|trouser|chino|cargo|jogger|track|pant|pajama|bottom|short|dhoti|legging|skirt|palazzo)/.test(s)) {
    return 'bottomwear';
  }
  if (/(kurta|kurti|sherwani|pathani|anarkali|salwar|saree|lehenga|ethnic|tunic)/.test(s) || st === 'traditional') {
    return 'ethnic_top';
  }
  if (/(footwear|shoe|sneaker|loafer|watch|belt|accessor|handbag|wallet|scarf|dupatta)/.test(s)) {
    return 'accessory';
  }
  if (/\bformal shirt/.test(s) || (/\bshirts?\b/.test(s) && !/\b(t-shirts?|t shirts?|tees?)\b/.test(s) && st === 'formal')) {
    return 'formal_top';
  }
  if (/\b(shirts?|polos?)\b/.test(s) && !/\b(t-shirts?|t shirts?|tees?)\b/.test(s)) {
    return 'shirt_top';
  }
  if (/\b(t-shirts?|t shirts?|tees?|oversize|down shoulder|henley|tops?)\b/.test(s)) {
    return 'tee_top';
  }
  return 'topwear';
}

const ROLE_COMPLEMENT_MAP = {
  shirt_top:  { bottomwear: 98, outerwear: 88, tee_top: 84, formal_top: 76, shirt_top: 72, accessory: 75, ethnic_top: 40 },
  formal_top: { bottomwear: 98, outerwear: 94, formal_top: 78, shirt_top: 72, accessory: 80, tee_top: 45, ethnic_top: 42 },
  tee_top:    { bottomwear: 98, outerwear: 88, shirt_top: 85, tee_top: 76, accessory: 74, formal_top: 50, ethnic_top: 35 },
  topwear:    { bottomwear: 96, outerwear: 86, tee_top: 80, shirt_top: 80, accessory: 74, ethnic_top: 42 },
  bottomwear: { shirt_top: 98, tee_top: 97, formal_top: 90, outerwear: 88, ethnic_top: 84, topwear: 92, accessory: 76, bottomwear: 58 },
  outerwear:  { shirt_top: 96, tee_top: 94, formal_top: 94, bottomwear: 92, ethnic_top: 82, accessory: 72, outerwear: 55 },
  ethnic_top: { bottomwear: 96, outerwear: 92, ethnic_top: 82, accessory: 80, shirt_top: 45, tee_top: 30 },
  accessory:  { shirt_top: 86, formal_top: 86, bottomwear: 84, tee_top: 80, ethnic_top: 82, outerwear: 80, accessory: 60 },
};

function getCategoryCompatibilityScore(srcProduct, tgtProduct) {
  const srcRole = inferGarmentRole(srcProduct.category_slug || srcProduct.cat_slug, srcProduct.title, srcProduct.style);
  const tgtRole = inferGarmentRole(tgtProduct.category_slug || tgtProduct.cat_slug, tgtProduct.title, tgtProduct.style);

  let score = ROLE_COMPLEMENT_MAP[srcRole]?.[tgtRole] ?? 65;

  // Fine-grained category synergy boosts
  const srcSlug = String(srcProduct.category_slug || srcProduct.cat_slug || '').toLowerCase();
  const tgtSlug = String(tgtProduct.category_slug || tgtProduct.cat_slug || '').toLowerCase();
  const tgtText = `${tgtSlug} ${tgtProduct.title || ''}`.toLowerCase();

  if (srcRole === 'shirt_top' && (tgtSlug === 'jeans' || tgtSlug.includes('chino') || tgtSlug.includes('trouser'))) score = 98;
  if (srcRole === 'formal_top' && (tgtSlug.includes('formal-trouser') || tgtSlug.includes('trouser') || tgtSlug.includes('blazer'))) score = 99;
  if (srcRole === 'tee_top' && (tgtSlug === 'jeans' || tgtSlug.includes('cargo') || tgtText.includes('track') || tgtSlug.includes('jogger'))) score = 98;
  if (srcRole === 'ethnic_top' && (tgtSlug.includes('pajama') || tgtSlug.includes('nehru') || tgtSlug.includes('trouser') || tgtSlug.includes('ethnic'))) score = 97;

  return { score, sourceRole: srcRole, targetRole: tgtRole };
}

async function getManualTargetsForProduct(sourceProductId) {
  try {
    const res = await pool.query(
      `SELECT r.*, p.title AS target_title, p.price, p.discount_percent, p.gender,
              c.name AS category_name, c.slug AS category_slug,
              (SELECT image_url FROM src_product_images WHERE product_id=p.id AND is_primary=TRUE LIMIT 1) AS primary_image
       FROM src_product_relationships r
       JOIN src_products p ON p.id = r.target_product_id
       LEFT JOIN src_categories c ON c.id = p.category_id
       WHERE r.source_product_id = $1 AND r.is_active = TRUE AND p.deleted_at IS NULL AND p.status = 'approved'
       ORDER BY r.priority DESC, r.id ASC`,
      [sourceProductId]
    );
    return res.rows;
  } catch (err) {
    if (err.message && (err.message.includes('does not exist') || err.message.includes('relation'))) {
      console.warn('[ProductRelationshipService] src_product_relationships table missing — returning empty. Run migrations to fix.');
    }
    return [];
  }
}

async function listManualRelationships({ sourceProductId, type, limit = 100 } = {}) {
  try {
    const conditions = ['1=1'];
    const values = [];
    let idx = 1;
    if (sourceProductId) { conditions.push(`r.source_product_id = $${idx++}`); values.push(sourceProductId); }
    if (type) { conditions.push(`r.relationship_type = $${idx++}`); values.push(type); }
    values.push(Math.min(200, Math.max(1, Number(limit) || 100)));

    const res = await pool.query(
      `SELECT r.*,
              sp.title AS source_title, sc.name AS source_category,
              (SELECT image_url FROM src_product_images WHERE product_id=sp.id AND is_primary=TRUE LIMIT 1) AS source_image,
              tp.title AS target_title, tp.price AS target_price, tc.name AS target_category,
              (SELECT image_url FROM src_product_images WHERE product_id=tp.id AND is_primary=TRUE LIMIT 1) AS target_image
       FROM src_product_relationships r
       JOIN src_products sp ON sp.id = r.source_product_id
       LEFT JOIN src_categories sc ON sc.id = sp.category_id
       JOIN src_products tp ON tp.id = r.target_product_id
       LEFT JOIN src_categories tc ON tc.id = tp.category_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY r.priority DESC, r.created_at DESC
       LIMIT $${idx}`,
      values
    );
    return res.rows;
  } catch (err) {
    if (err.message && (err.message.includes('does not exist') || err.message.includes('relation'))) {
      console.warn('[ProductRelationshipService] src_product_relationships table missing — returning empty. Run migrations to fix.');
    }
    return [];
  }
}

async function upsertManualRelationship({ sourceProductId, targetProductId, relationshipType = 'complementary', priority = 100, notes = '', createdBy = null }) {
  if (Number(sourceProductId) === Number(targetProductId)) {
    throw new Error('Source and target product must be different');
  }
  const res = await pool.query(
    `INSERT INTO src_product_relationships (source_product_id, target_product_id, relationship_type, priority, notes, is_active, created_by)
     VALUES ($1, $2, $3, $4, $5, TRUE, $6)
     ON CONFLICT (source_product_id, target_product_id, relationship_type)
     DO UPDATE SET priority = $4, notes = $5, is_active = TRUE
     RETURNING *`,
    [sourceProductId, targetProductId, relationshipType, Number(priority) || 100, notes || null, createdBy]
  );
  return res.rows[0];
}

async function deleteManualRelationship(id) {
  await pool.query('DELETE FROM src_product_relationships WHERE id = $1', [id]);
}

module.exports = {
  inferGarmentRole,
  getCategoryCompatibilityScore,
  getManualTargetsForProduct,
  listManualRelationships,
  upsertManualRelationship,
  deleteManualRelationship,
};
