const { pool } = require('../config/db');
const { getEffectiveBusinessId } = require('../middleware/tenant');

const getCart = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query(
      `SELECT c.id, c.quantity, c.product_id, c.variant_id,
        COALESCE(NULLIF(v.color,''), c.selected_colour, p.primary_colour) AS selected_colour,
        COALESCE(NULLIF(v.color_hex,''), c.color_hex, p.hex_colour) AS color_hex,
        c.combo_group_id, c.combo_discount_percent,
        p.title, p.product_code, COALESCE(v.mrp, p.mrp, p.price) AS price,
        COALESCE(v.discount_percent, p.discount_percent) AS discount_percent,
        v.selling_price AS variant_selling_price,
        p.status, p.primary_colour, p.hex_colour, p.available_colours,
        v.size, v.color, v.sku, v.barcode, v.stock, v.extra_price, v.variant_label,
        COALESCE(
          (SELECT img.image_url FROM src_product_images img
           WHERE img.product_id = p.id
             AND (
               (v.color_id IS NOT NULL AND img.color_id = v.color_id)
               OR (NULLIF(COALESCE(v.color, c.selected_colour),'') IS NOT NULL
                   AND LOWER(COALESCE(img.color_name,'')) = LOWER(COALESCE(v.color, c.selected_colour,'')))
             )
           ORDER BY img.is_primary DESC, img.sort_order ASC LIMIT 1),
          (SELECT image_url FROM src_product_images WHERE product_id=p.id ORDER BY is_primary DESC, sort_order ASC LIMIT 1)
        ) AS image_url
       FROM src_cart c
       JOIN src_products p ON c.product_id = p.id
       LEFT JOIN src_product_variants v ON c.variant_id = v.id
       WHERE c.user_id=$1 AND c.business_id=$2 AND p.business_id=$2 AND p.deleted_at IS NULL
       ORDER BY c.created_at DESC, c.id DESC`,
      [req.user.id, businessId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const addToCart = async (req, res) => {
  const { product_id, variant_id, quantity = 1, selected_colour = null } = req.body;
  if (!product_id || !variant_id) return res.status(400).json({ message: 'Product and variant required' });
  try {
    const businessId = getEffectiveBusinessId(req);
    const variant = await pool.query(
      `SELECT v.stock, COALESCE(v.is_available, TRUE) AS is_available,
              COALESCE(NULLIF(v.color,''), $3, p.primary_colour) AS resolved_colour,
              COALESCE(NULLIF(v.color_hex,''), p.hex_colour) AS resolved_hex
       FROM src_product_variants v
       JOIN src_products p ON p.id = v.product_id
       WHERE v.id=$1 AND v.product_id=$2 AND p.business_id=$4 AND p.deleted_at IS NULL`,
      [variant_id, product_id, selected_colour || null, businessId]
    );
    if (!variant.rows.length) return res.status(404).json({ message: 'Variant not found' });
    if (variant.rows[0].is_available === false) return res.status(400).json({ message: 'Selected option is currently unavailable' });
    if (variant.rows[0].stock < quantity) return res.status(400).json({ message: 'Insufficient stock' });

    const result = await pool.query(
      `INSERT INTO src_cart (business_id, user_id, product_id, variant_id, quantity, selected_colour, color_hex)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (user_id, product_id, variant_id) DO UPDATE
       SET quantity = src_cart.quantity + $5,
           business_id = $1,
           selected_colour = COALESCE(EXCLUDED.selected_colour, src_cart.selected_colour),
           color_hex = COALESCE(EXCLUDED.color_hex, src_cart.color_hex)
       RETURNING *`,
      [businessId, req.user.id, product_id, variant_id, quantity, variant.rows[0].resolved_colour || null, variant.rows[0].resolved_hex || null]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const updateCart = async (req, res) => {
  const quantity = parseInt(req.body.quantity, 10);
  if (!quantity || quantity < 1) return res.status(400).json({ message: 'Invalid quantity' });
  try {
    const existing = await pool.query(
      `SELECT c.id, c.variant_id, v.stock, COALESCE(v.is_available, TRUE) AS is_available, v.size, v.color
       FROM src_cart c
       LEFT JOIN src_product_variants v ON v.id = c.variant_id
       WHERE c.id=$1 AND c.user_id=$2`,
      [req.params.id, req.user.id]
    );
    if (!existing.rows.length) return res.status(404).json({ message: 'Cart item not found' });
    const row = existing.rows[0];
    if (row.variant_id) {
      if (row.is_available === false) return res.status(400).json({ message: 'Selected option is currently unavailable' });
      if (Number(row.stock || 0) < quantity) {
        return res.status(400).json({ message: `Only ${Number(row.stock || 0)} unit(s) available for ${[row.color, row.size].filter(Boolean).join(' / ')}` });
      }
    }
    const result = await pool.query(
      'UPDATE src_cart SET quantity=$1 WHERE id=$2 AND user_id=$3 RETURNING *',
      [quantity, req.params.id, req.user.id]
    );
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const removeFromCart = async (req, res) => {
  try {
    await pool.query('DELETE FROM src_cart WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
    res.json({ message: 'Removed from cart' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const clearCart = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    await pool.query('DELETE FROM src_cart WHERE user_id=$1 AND business_id=$2', [req.user.id, businessId]);
    res.json({ message: 'Cart cleared' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

module.exports = { getCart, addToCart, updateCart, removeFromCart, clearCart };
