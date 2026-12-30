const { pool } = require('../config/db');
const { getEffectiveBusinessId } = require('../middleware/tenant');

// ── Wishlist ──────────────────────────────────────────────────────────────────
const getWishlist = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query(
      `SELECT p.id, p.title, p.price, p.discount_percent,
        (SELECT image_url FROM src_product_images WHERE product_id=p.id AND is_primary=TRUE LIMIT 1) as image_url,
        (SELECT AVG(rating)::NUMERIC(3,1) FROM src_reviews WHERE product_id=p.id) as avg_rating
       FROM src_wishlist w JOIN src_products p ON w.product_id=p.id
       WHERE w.user_id=$1 AND w.business_id=$2 AND p.business_id=$2 AND p.deleted_at IS NULL ORDER BY w.created_at DESC`,
      [req.user.id, businessId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const toggleWishlist = async (req, res) => {
  const { product_id } = req.body;
  if (!product_id) return res.status(400).json({ message: 'Product ID required' });
  try {
    const businessId = getEffectiveBusinessId(req);
    const prod = await pool.query('SELECT id FROM src_products WHERE id=$1 AND business_id=$2 AND deleted_at IS NULL', [product_id, businessId]);
    if (!prod.rows.length) return res.status(404).json({ message: 'Product not found' });
    const exists = await pool.query('SELECT 1 FROM src_wishlist WHERE user_id=$1 AND product_id=$2 AND business_id=$3', [req.user.id, product_id, businessId]);
    if (exists.rows.length) {
      await pool.query('DELETE FROM src_wishlist WHERE user_id=$1 AND product_id=$2 AND business_id=$3', [req.user.id, product_id, businessId]);
      return res.json({ wishlisted: false });
    }
    await pool.query('INSERT INTO src_wishlist (business_id, user_id, product_id) VALUES ($1,$2,$3)', [businessId, req.user.id, product_id]);
    res.json({ wishlisted: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Addresses ─────────────────────────────────────────────────────────────────
const getAddresses = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query('SELECT * FROM src_addresses WHERE user_id=$1 AND business_id=$2 ORDER BY is_default DESC, created_at DESC', [req.user.id, businessId]);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const addAddress = async (req, res) => {
  const { full_name, mobile, address, city, state, pincode, landmark, is_default } = req.body;
  if (!full_name || !mobile || !address || !city || !state || !pincode)
    return res.status(400).json({ message: 'All address fields required' });
  try {
    const businessId = getEffectiveBusinessId(req);
    if (is_default) await pool.query('UPDATE src_addresses SET is_default=FALSE WHERE user_id=$1 AND business_id=$2', [req.user.id, businessId]);
    const result = await pool.query(
      `INSERT INTO src_addresses (business_id, user_id, full_name, mobile, address, city, state, pincode, landmark, is_default)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [businessId, req.user.id, full_name, mobile, address, city, state, pincode, landmark || null, is_default || false]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const updateAddress = async (req, res) => {
  const { full_name, mobile, address, city, state, pincode, landmark, is_default } = req.body;
  try {
    if (is_default) await pool.query('UPDATE src_addresses SET is_default=FALSE WHERE user_id=$1', [req.user.id]);
    const result = await pool.query(
      `UPDATE src_addresses SET full_name=$1, mobile=$2, address=$3, city=$4, state=$5, pincode=$6, landmark=$7, is_default=$8
       WHERE id=$9 AND user_id=$10 RETURNING *`,
      [full_name, mobile, address, city, state, pincode, landmark || null, is_default || false, req.params.id, req.user.id]
    );
    if (!result.rows.length) return res.status(404).json({ message: 'Address not found' });
    res.json(result.rows[0]);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const deleteAddress = async (req, res) => {
  try {
    await pool.query('DELETE FROM src_addresses WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
    res.json({ message: 'Address deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// ── Notifications ─────────────────────────────────────────────────────────────
const getNotifications = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query(
      'SELECT * FROM src_notifications WHERE user_id=$1 AND (business_id=$2 OR business_id IS NULL) ORDER BY created_at DESC LIMIT 50',
      [req.user.id, businessId]
    );
    res.json(result.rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const getUnreadCount = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query(
      'SELECT COUNT(*) FROM src_notifications WHERE user_id=$1 AND (business_id=$2 OR business_id IS NULL) AND is_read=FALSE',
      [req.user.id, businessId]
    );
    res.json({ count: parseInt(result.rows[0].count) });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const markNotificationsRead = async (req, res) => {
  try {
    await pool.query('UPDATE src_notifications SET is_read=TRUE WHERE user_id=$1', [req.user.id]);
    res.json({ message: 'Marked as read' });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const markOneRead = async (req, res) => {
  try {
    await pool.query(
      'UPDATE src_notifications SET is_read=TRUE WHERE id=$1 AND user_id=$2',
      [req.params.id, req.user.id]
    );
    res.json({ message: 'Marked as read' });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

module.exports = { getWishlist, toggleWishlist, getAddresses, addAddress, updateAddress, deleteAddress, getNotifications, getUnreadCount, markNotificationsRead, markOneRead };
