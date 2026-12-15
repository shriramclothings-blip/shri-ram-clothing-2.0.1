/**
 * MediaManagementService
 * Centralized media library service built directly on Cloudinary + PostgreSQL
 * (src_admin_cloud_files, src_admin_cloud_folders, and active storefront asset URLs).
 */

const { pool } = require('../config/db');
const { cloudinary } = require('../config/cloudinary');

async function findAssetUsageUrls() {
  const [banners, prodImgs, reels, cats] = await Promise.all([
    pool.query(`SELECT desktop_image, mobile_image, video_url FROM src_banners`).catch(() => ({ rows: [] })),
    pool.query(`SELECT image_url FROM src_product_images`).catch(() => ({ rows: [] })),
    pool.query(`SELECT video_url, thumbnail_url FROM src_reels`).catch(() => ({ rows: [] })),
    pool.query(`SELECT image_url FROM src_categories WHERE image_url IS NOT NULL`).catch(() => ({ rows: [] })),
  ]);

  const usageMap = new Map();
  const track = (url, source) => {
    if (!url || typeof url !== 'string') return;
    const clean = url.trim();
    if (!clean) return;
    if (!usageMap.has(clean)) usageMap.set(clean, []);
    usageMap.get(clean).push(source);
  };

  for (const b of banners.rows) {
    track(b.desktop_image, 'banner:desktop');
    track(b.mobile_image, 'banner:mobile');
    track(b.video_url, 'banner:video');
  }
  for (const p of prodImgs.rows) track(p.image_url, 'product');
  for (const r of reels.rows) {
    track(r.video_url, 'reel:video');
    track(r.thumbnail_url, 'reel:thumbnail');
  }
  for (const c of cats.rows) track(c.image_url, 'category');

  return usageMap;
}

async function listUnifiedLibrary({ folderId = null, search = '', type = 'all', page = 1, limit = 30 } = {}) {
  const values = [];
  const where = [`deleted_at IS NULL`, `is_trashed = FALSE`];

  if (folderId) {
    values.push(parseInt(folderId, 10));
    where.push(`folder_id = $${values.length}`);
  }
  if (type && type !== 'all') {
    values.push(type);
    where.push(`resource_type = $${values.length}`);
  }
  if (search) {
    values.push(`%${search}%`);
    where.push(`(display_name ILIKE $${values.length} OR original_filename ILIKE $${values.length} OR tags::text ILIKE $${values.length})`);
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const pageSize = Math.min(100, parseInt(limit, 10) || 30);
  const offset = (pageNum - 1) * pageSize;

  const [countRes, filesRes, foldersRes, usageMap, bannersRes, reelsRes] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total FROM src_admin_cloud_files WHERE ${where.join(' AND ')}`, values),
    pool.query(
      `SELECT * FROM src_admin_cloud_files WHERE ${where.join(' AND ')} ORDER BY uploaded_at DESC LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, pageSize, offset]
    ),
    pool.query(`SELECT id, name, slug, parent_id, path FROM src_admin_cloud_folders ORDER BY path ASC, name ASC`),
    findAssetUsageUrls(),
    (!folderId && pageNum === 1)
      ? pool.query(`SELECT id, heading, desktop_image, mobile_image, video_url, created_at FROM src_banners ORDER BY id DESC LIMIT 20`).catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
    (!folderId && pageNum === 1)
      ? pool.query(`SELECT id, title, video_url, thumbnail_url, created_at FROM src_reels ORDER BY id DESC LIMIT 20`).catch(() => ({ rows: [] }))
      : Promise.resolve({ rows: [] }),
  ]);

  const seenUrls = new Set();
  const cloudItems = filesRes.rows.map(r => {
    const url = r.secure_url || r.cdn_url;
    if (url) seenUrls.add(url);
    const usedIn = usageMap.get(url) || [];
    return {
      id: r.id,
      source: 'cloud_library',
      title: r.display_name || r.original_filename,
      resource_type: r.resource_type,
      format: r.format,
      width: r.width,
      height: r.height,
      size_bytes: r.size_bytes,
      human_size: r.size_bytes ? `${(r.size_bytes / 1024 / 1024).toFixed(2)} MB` : null,
      url,
      preview_url: r.thumbnail_url || url,
      folder_id: r.folder_id,
      used_in: usedIn,
      is_unused: usedIn.length === 0,
      created_at: r.uploaded_at || r.created_at,
    };
  });

  // Surface existing Cloudinary banner/reel media into the library picker so admin can reuse anything already uploaded
  const storefrontItems = [];
  const pushStorefront = (key, title, url, rType, createdAt) => {
    if (!url || seenUrls.has(url)) return;
    if (type !== 'all' && rType !== type) return;
    if (search && !String(title).toLowerCase().includes(search.toLowerCase()) && !url.toLowerCase().includes(search.toLowerCase())) return;
    seenUrls.add(url);
    storefrontItems.push({
      id: key,
      source: 'storefront_asset',
      title,
      resource_type: rType,
      format: url.split('.').pop()?.split('?')[0]?.slice(0, 6) || null,
      width: null,
      height: null,
      size_bytes: null,
      human_size: null,
      url,
      preview_url: url,
      folder_id: null,
      used_in: usageMap.get(url) || ['storefront'],
      is_unused: false,
      created_at: createdAt,
    });
  };

  for (const b of bannersRes.rows) {
    pushStorefront(`ban_d_${b.id}`, `${b.heading || 'Banner'} (Desktop)`, b.desktop_image, 'image', b.created_at);
    pushStorefront(`ban_m_${b.id}`, `${b.heading || 'Banner'} (Mobile)`, b.mobile_image, 'image', b.created_at);
    pushStorefront(`ban_v_${b.id}`, `${b.heading || 'Banner'} (Video)`, b.video_url, 'video', b.created_at);
  }
  for (const r of reelsRes.rows) {
    pushStorefront(`reel_v_${r.id}`, r.title || `Reel #${r.id}`, r.video_url, 'video', r.created_at);
    pushStorefront(`reel_t_${r.id}`, `${r.title || 'Reel'} (Thumbnail)`, r.thumbnail_url, 'image', r.created_at);
  }

  return {
    page: pageNum,
    limit: pageSize,
    total: countRes.rows[0]?.total || 0,
    folders: foldersRes.rows,
    items: [...cloudItems, ...storefrontItems],
  };
}

async function deleteUnusedLibraryFile(id) {
  const res = await pool.query(`SELECT * FROM src_admin_cloud_files WHERE id = $1 LIMIT 1`, [id]);
  if (!res.rows.length) throw Object.assign(new Error('Media file not found'), { status: 404 });
  const file = res.rows[0];
  const usageMap = await findAssetUsageUrls();
  const usedIn = usageMap.get(file.secure_url) || [];
  if (usedIn.length > 0) {
    throw Object.assign(new Error(`Cannot delete: asset is actively used in ${usedIn[0]}`), { status: 409 });
  }
  if (file.public_id) {
    await cloudinary.uploader.destroy(file.public_id, { resource_type: file.resource_type || 'image' }).catch(() => {});
  }
  await pool.query(`DELETE FROM src_admin_cloud_files WHERE id = $1`, [id]);
  return { deleted: true, id: file.id };
}

module.exports = {
  findAssetUsageUrls,
  listUnifiedLibrary,
  deleteUnusedLibraryFile,
};
