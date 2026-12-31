const { pool } = require('../config/db');
const { invalidate } = require('../services/cacheService');
const HomepageContentService = require('../services/HomepageContentService');
const { getEffectiveBusinessId } = require('../middleware/tenant');

// ── BANNERS ───────────────────────────────────────────────────────────────────

const getBanners = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query('SELECT * FROM src_banners WHERE business_id=$1 ORDER BY sort_order ASC, created_at DESC', [businessId]);
    res.json(result.rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const getActiveBanners = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query(`
      SELECT * FROM src_banners
      WHERE business_id = $1
        AND is_active = TRUE
        AND (banner_slot = 'hero' OR banner_slot IS NULL)
        AND (starts_at IS NULL OR starts_at <= NOW())
        AND (ends_at IS NULL OR ends_at >= NOW())
      ORDER BY sort_order ASC
    `, [businessId]);
    res.json(result.rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const getActiveMidBanners = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query(`
      SELECT * FROM src_banners
      WHERE business_id = $1
        AND is_active = TRUE
        AND banner_slot = 'mid'
        AND (starts_at IS NULL OR starts_at <= NOW())
        AND (ends_at IS NULL OR ends_at >= NOW())
      ORDER BY sort_order ASC
    `, [businessId]);
    res.json(result.rows);
  } catch (err) {
    console.warn('mid-banners query failed (column may not exist yet):', err.message);
    res.json([]);
  }
};

const createBanner = async (req, res) => {
  const { heading, subheading, description, cta_text, cta_link, sort_order, is_active, starts_at, ends_at, banner_slot, aspect_ratio, focal_point, style_config } = req.body;
  const businessId = getEffectiveBusinessId(req);
  const desktop_image = req.files?.desktop?.[0]?.path || req.body.desktop_image || null;
  const mobile_image  = req.files?.mobile?.[0]?.path  || req.body.mobile_image  || null;
  const video_url     = req.files?.video?.[0]?.path   || req.body.video_url     || null;
  try {
    const result = await pool.query(
      `INSERT INTO src_banners (business_id, heading, subheading, description, cta_text, cta_link, desktop_image, mobile_image, video_url, banner_slot, aspect_ratio, focal_point, style_config, sort_order, is_active, starts_at, ends_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17) RETURNING *`,
      [businessId, heading || null, subheading || null, description || null, cta_text || null, cta_link || null,
       desktop_image, mobile_image, video_url, banner_slot || 'hero',
       aspect_ratio || '16:6.5', focal_point || '50% 50%',
       typeof style_config === 'string' ? style_config : JSON.stringify(style_config || {}),
       sort_order || 0, is_active !== 'false',
       starts_at || null, ends_at || null]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const updateBanner = async (req, res) => {
  const { heading, subheading, description, cta_text, cta_link, sort_order, is_active, starts_at, ends_at, banner_slot, aspect_ratio, focal_point, style_config } = req.body;
  const desktop_image = req.files?.desktop?.[0]?.path || req.body.desktop_image;
  const mobile_image  = req.files?.mobile?.[0]?.path  || req.body.mobile_image;
  const video_url     = req.files?.video?.[0]?.path   || req.body.video_url;
  try {
    const fields = [], values = [];
    let idx = 1;
    const set = (col, val) => { if (val !== undefined) { fields.push(`${col}=$${idx++}`); values.push(val); } };
    set('heading', heading);
    set('subheading', subheading);
    set('description', description);
    set('cta_text', cta_text);
    set('cta_link', cta_link);
    set('sort_order', sort_order);
    set('banner_slot', banner_slot);
    set('aspect_ratio', aspect_ratio);
    set('focal_point', focal_point);
    if (style_config !== undefined) {
      fields.push(`style_config=$${idx++}::jsonb`);
      values.push(typeof style_config === 'string' ? style_config : JSON.stringify(style_config || {}));
    }
    set('is_active', is_active !== undefined ? is_active !== 'false' && is_active !== false : undefined);
    set('starts_at', starts_at || null);
    set('ends_at', ends_at || null);
    if (desktop_image !== undefined && desktop_image !== '') { fields.push(`desktop_image=$${idx++}`); values.push(desktop_image); }
    if (mobile_image !== undefined && mobile_image !== '')  { fields.push(`mobile_image=$${idx++}`);  values.push(mobile_image); }
    if (video_url !== undefined && video_url !== '')     { fields.push(`video_url=$${idx++}`);     values.push(video_url); }
    if (req.body.remove_desktop === 'true') { fields.push(`desktop_image=$${idx++}`); values.push(null); }
    if (req.body.remove_mobile === 'true')  { fields.push(`mobile_image=$${idx++}`);  values.push(null); }
    if (req.body.remove_video === 'true')   { fields.push(`video_url=$${idx++}`);     values.push(null); }
    if (!fields.length) return res.status(400).json({ message: 'Nothing to update' });
    values.push(req.params.id, getEffectiveBusinessId(req));
    const result = await pool.query(`UPDATE src_banners SET ${fields.join(',')} WHERE id=$${idx} AND business_id=$${idx + 1} RETURNING *`, values);
    if (!result.rows.length) return res.status(404).json({ message: 'Banner not found' });
    res.json(result.rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const deleteBanner = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    await pool.query('DELETE FROM src_banners WHERE id=$1 AND business_id=$2', [req.params.id, businessId]);
    res.json({ message: 'Banner deleted' });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const reorderBanners = async (req, res) => {
  const { orders } = req.body; // [{ id, sort_order }]
  const businessId = getEffectiveBusinessId(req);
  try {
    for (const item of orders) {
      await pool.query('UPDATE src_banners SET sort_order=$1 WHERE id=$2 AND business_id=$3', [item.sort_order, item.id, businessId]);
    }
    res.json({ message: 'Reordered' });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

// ── HOMEPAGE SECTIONS ─────────────────────────────────────────────────────────

const getSections = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query('SELECT * FROM src_homepage_sections WHERE business_id=$1 ORDER BY sort_order ASC', [businessId]);
    res.json(result.rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const getActiveSections = async (req, res) => {
  try {
    const isAdmin = req.user && ['admin', 'super_admin'].includes(req.user.role);
    const previewDraft = req.query.preview === 'draft' && isAdmin;
    const catSettings = await getResolvedCategorySettings(getScopedBusinessId(req));

    let rawRows = [];
    if (previewDraft) {
      const builderState = await HomepageContentService.getBuilderState(getScopedBusinessId(req) || 1);
      rawRows = (builderState.draft_sections || []).filter(s => s.is_active !== false);
    } else {
      const bizId = getEffectiveBusinessId(req);
      const result = await pool.query('SELECT * FROM src_homepage_sections WHERE business_id=$1 AND is_active=TRUE ORDER BY sort_order ASC, id ASC', [bizId]);
      rawRows = result.rows || [];
    }

    const rows = rawRows.filter(sec => {
      if (catSettings.is_multi_category) return true;
      if (!catSettings.women_enabled && String(sec.type || '').startsWith('women_')) return false;
      if (!catSettings.men_enabled && (String(sec.type || '').startsWith('men_') || sec.type === 'trending_products' || sec.type === 'best_sellers')) return false;
      return true;
    });
    res.json(rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const createSection = async (req, res) => {
  const { type, title, subtitle, config, sort_order, is_active } = req.body;
  if (!type) return res.status(400).json({ message: 'Section type required' });
  const businessId = getEffectiveBusinessId(req);
  try {
    const result = await pool.query(
      `INSERT INTO src_homepage_sections (business_id, type, title, subtitle, config, sort_order, is_active)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [businessId, type, title || null, subtitle || null,
       typeof config === 'string' ? config : JSON.stringify(config || {}),
       sort_order || 0, is_active !== false]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const updateSection = async (req, res) => {
  const { title, subtitle, config, sort_order, is_active } = req.body;
  const businessId = getEffectiveBusinessId(req);
  try {
    const fields = [], values = [];
    let idx = 1;
    if (title !== undefined)     { fields.push(`title=$${idx++}`);      values.push(title); }
    if (subtitle !== undefined)  { fields.push(`subtitle=$${idx++}`);   values.push(subtitle); }
    if (config !== undefined)    { fields.push(`config=$${idx++}`);     values.push(typeof config === 'string' ? config : JSON.stringify(config)); }
    if (sort_order !== undefined){ fields.push(`sort_order=$${idx++}`); values.push(sort_order); }
    if (is_active !== undefined) { fields.push(`is_active=$${idx++}`);  values.push(is_active); }
    if (!fields.length) return res.status(400).json({ message: 'Nothing to update' });
    values.push(req.params.id, businessId);
    const result = await pool.query(`UPDATE src_homepage_sections SET ${fields.join(',')} WHERE id=$${idx} AND business_id=$${idx + 1} RETURNING *`, values);
    res.json(result.rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const deleteSection = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    await pool.query('DELETE FROM src_homepage_sections WHERE id=$1 AND business_id=$2', [req.params.id, businessId]);
    res.json({ message: 'Section deleted' });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const reorderSections = async (req, res) => {
  const { orders } = req.body;
  const businessId = getEffectiveBusinessId(req);
  try {
    for (const item of orders) {
      await pool.query('UPDATE src_homepage_sections SET sort_order=$1 WHERE id=$2 AND business_id=$3', [item.sort_order, item.id, businessId]);
    }
    res.json({ message: 'Reordered' });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

// ── REELS ─────────────────────────────────────────────────────────────────────

const getReels = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query(`
      SELECT r.*, p.title as product_title,
        (SELECT image_url FROM src_product_images WHERE product_id=p.id AND is_primary=TRUE LIMIT 1) as product_image
      FROM src_reels r
      LEFT JOIN src_products p ON r.product_id = p.id
      WHERE p.business_id = $1 OR (r.product_id IS NULL AND $1 = 1)
      ORDER BY r.sort_order ASC, r.created_at DESC
    `, [businessId]);
    res.json(result.rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const getActiveReels = async (req, res) => {
  try {
    const businessId = getEffectiveBusinessId(req);
    const result = await pool.query(`
      SELECT r.*, p.title as product_title, p.price as product_price,
        (SELECT image_url FROM src_product_images WHERE product_id=p.id AND is_primary=TRUE LIMIT 1) as product_image
      FROM src_reels r
      LEFT JOIN src_products p ON r.product_id = p.id
      WHERE r.is_active = TRUE AND (p.business_id = $1 OR (r.product_id IS NULL AND $1 = 1))
      ORDER BY r.sort_order ASC
    `, [businessId]);
    res.json(result.rows);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const createReel = async (req, res) => {
  const { title, product_id, sort_order, is_active } = req.body;
  const video_url     = req.files?.video?.[0]?.path     || req.body.video_url;
  const thumbnail_url = req.files?.thumbnail?.[0]?.path || req.body.thumbnail_url || null;
  if (!video_url) return res.status(400).json({ message: 'Video is required' });
  try {
    const result = await pool.query(
      `INSERT INTO src_reels (video_url, thumbnail_url, title, product_id, sort_order, is_active)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [video_url, thumbnail_url, title || null, product_id || null, sort_order || 0, is_active !== false]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const updateReel = async (req, res) => {
  const { title, product_id, sort_order, is_active } = req.body;
  const video_url     = req.files?.video?.[0]?.path     || req.body.video_url;
  const thumbnail_url = req.files?.thumbnail?.[0]?.path || req.body.thumbnail_url;
  try {
    const fields = [], values = [];
    let idx = 1;
    if (title !== undefined)      { fields.push(`title=$${idx++}`);         values.push(title); }
    if (product_id !== undefined) { fields.push(`product_id=$${idx++}`);    values.push(product_id || null); }
    if (sort_order !== undefined) { fields.push(`sort_order=$${idx++}`);    values.push(sort_order); }
    if (is_active !== undefined)  { fields.push(`is_active=$${idx++}`);     values.push(is_active); }
    if (video_url)                { fields.push(`video_url=$${idx++}`);     values.push(video_url); }
    if (thumbnail_url)            { fields.push(`thumbnail_url=$${idx++}`); values.push(thumbnail_url); }
    if (!fields.length) return res.status(400).json({ message: 'Nothing to update' });
    values.push(req.params.id);
    const result = await pool.query(`UPDATE src_reels SET ${fields.join(',')} WHERE id=$${idx} RETURNING *`, values);
    res.json(result.rows[0]);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const deleteReel = async (req, res) => {
  try {
    await pool.query('DELETE FROM src_reels WHERE id=$1', [req.params.id]);
    res.json({ message: 'Reel deleted' });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

// ── HOMEPAGE SETTINGS ─────────────────────────────────────────────────────────
// Settings are scoped to a business_id.  NULL business_id = global/platform defaults.
// Public GET resolves: tenant-specific → global fallback → empty object.

const getScopedBusinessId = (req) => {
  if (req.user && req.user.id && req.user.role !== 'super_admin' && req.user.business_id) {
    return Number(req.user.business_id);
  }
  return req.tenant?.business_id || req.user?.business_id || null;
};

const getSettings = async (req, res) => {
  try {
    const businessId = getScopedBusinessId(req) || 1;
    // STRICT tenant isolation: NEVER fall back to business_id = 1 for another tenant!
    const result = await pool.query(
      `SELECT DISTINCT ON (key) key, value
       FROM src_homepage_settings
       WHERE business_id = $1
       ORDER BY key, updated_at DESC NULLS LAST`,
      [businessId]
    );
    const settings = {};
    result.rows.forEach(r => { settings[r.key] = r.value; });
    return res.json(settings);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const updateSettings = async (req, res) => {
  const settings = req.body || {}; // { key: value, ... }
  const businessId = getScopedBusinessId(req) || 1;

  try {
    for (const [key, rawValue] of Object.entries(settings)) {
      const value = rawValue === null || rawValue === undefined ? '' : String(rawValue);
      await pool.query(
        `INSERT INTO src_homepage_settings (business_id, key, value, updated_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (business_id, key) DO UPDATE SET value = $3, updated_at = NOW()`,
        [businessId, key, value]
      );
    }
    res.json({ message: 'Settings saved', business_id: businessId });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

// ── CATEGORY & SEGMENT SETTINGS ───────────────────────────────────────────────
// Controls which gender / storefront segments are enabled site-wide, plus custom segments.
// Stored in src_homepage_settings using key: category_settings (JSON blob).

const DEFAULT_SEGMENTS = [
  {
    key: 'men',
    label: 'Men',
    slug: 'men',
    tagline: 'Refined Everyday Tailoring, Ethnic & Casual Wear',
    description: 'Shirts, polos, tees, denim, blazers, kurta sets & accessories for men.',
    image_url: '/og-image.jpg',
    enabled: true,
    is_core: true,
    show_in_nav: true,
    show_on_home: true,
    sort_order: 1,
  },
  {
    key: 'women',
    label: 'Women',
    slug: 'women',
    tagline: 'Timeless Indian Elegance & Contemporary Western Wear',
    description: 'Kurtis, kurta sets, anarkali suits, dresses, tops & accessories for women.',
    image_url: '/og-image.jpg',
    enabled: false,
    is_core: true,
    show_in_nav: true,
    show_on_home: true,
    sort_order: 2,
  },
];

const DEFAULT_CATEGORY_SETTINGS = {
  men_enabled: true,
  women_enabled: false,
  segments: DEFAULT_SEGMENTS,
  custom_categories: [],
};

const toSegmentSlug = (s = '') =>
  String(s).toLowerCase().trim().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').slice(0, 64);

function normalizeCategorySettings(raw = {}, bodyOverrides = {}) {
  const incoming = { ...(raw || {}), ...(bodyOverrides || {}) };
  const rawSegments = Array.isArray(incoming.segments) && incoming.segments.length
    ? incoming.segments
    : DEFAULT_SEGMENTS;

  const segMap = new Map();
  // Seed defaults first to preserve core metadata if missing
  for (const def of DEFAULT_SEGMENTS) {
    segMap.set(def.key, { ...def });
  }
  for (const seg of rawSegments) {
    if (!seg || (!seg.key && !seg.slug && !seg.label)) continue;
    const slug = toSegmentSlug(seg.slug || seg.key || seg.label);
    if (!slug) continue;
    const isCore = slug === 'men' || slug === 'women';
    const base = isCore ? segMap.get(slug) : {};
    segMap.set(slug, {
      ...base,
      key: slug,
      slug,
      label: String(seg.label || base.label || slug).trim(),
      tagline: String(seg.tagline ?? base.tagline ?? '').trim(),
      description: String(seg.description ?? base.description ?? '').trim(),
      image_url: (seg.image_url && !String(seg.image_url).includes('/images/cat-')) ? seg.image_url : (base.image_url || '/og-image.jpg'),
      enabled: seg.enabled !== undefined ? !!seg.enabled : (base.enabled ?? true),
      is_core: isCore,
      show_in_nav: seg.show_in_nav !== undefined ? !!seg.show_in_nav : true,
      show_on_home: seg.show_on_home !== undefined ? !!seg.show_on_home : true,
      sort_order: Number.isFinite(Number(seg.sort_order)) ? Number(seg.sort_order) : (base.sort_order ?? 10),
    });
  }

  // Bidirectional sync between top-level men_enabled/women_enabled and core segments
  const menSeg = segMap.get('men');
  const womenSeg = segMap.get('women');
  const menEnabled = bodyOverrides.men_enabled !== undefined
    ? !!bodyOverrides.men_enabled
    : (incoming.men_enabled !== undefined ? !!incoming.men_enabled : !!menSeg.enabled);
  const womenEnabled = bodyOverrides.women_enabled !== undefined
    ? !!bodyOverrides.women_enabled
    : (incoming.women_enabled !== undefined ? !!incoming.women_enabled : !!womenSeg.enabled);

  segMap.set('men', { ...menSeg, enabled: menEnabled });
  segMap.set('women', { ...womenSeg, enabled: womenEnabled });

  const segments = [...segMap.values()].sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
  const customCategories = Array.isArray(incoming.custom_categories) ? incoming.custom_categories : [];

  return {
    men_enabled: menEnabled,
    women_enabled: womenEnabled,
    segments,
    custom_categories: customCategories,
  };
}

const _catSettingsCache = new Map();

async function getResolvedCategorySettings(businessId = null) {
  const effBizId = Number(businessId) || 1;
  const now = Date.now();
  const hit = _catSettingsCache.get(effBizId);
  if (hit && (now - hit.fetchedAt) < 10000) {
    return hit.data;
  }
  try {
    // Check if this tenant is a multi-category retail store (non-primary / non-clothing)
    const bizRes = await pool.query(`SELECT tenant_key FROM src_businesses WHERE id = $1 LIMIT 1`, [effBizId]);
    const tenantKey = bizRes.rows[0]?.tenant_key || 'shri_ram';
    const isClothingStore = tenantKey === 'shri_ram' || effBizId === 1;

    const result = await pool.query(
      `SELECT value FROM src_homepage_settings WHERE key='category_settings' AND business_id=$1 LIMIT 1`,
      [effBizId]
    );
    const row = result.rows[0];

    let resolved;
    if (!isClothingStore && !row) {
      // Build dynamic non-clothing multi-category segments from this tenant's OWN categories!
      const cats = await pool.query(
        `SELECT id, name, slug, description, image_url FROM src_categories
         WHERE business_id = $1 AND parent_id IS NULL AND COALESCE(is_active, TRUE) = TRUE
         ORDER BY sort_order ASC, id ASC`,
        [effBizId]
      );
      resolved = {
        is_multi_category: true,
        men_enabled: false,
        women_enabled: false,
        segments: cats.rows.map((c, i) => ({
          key: c.slug,
          slug: c.slug,
          label: c.name,
          tagline: c.name,
          description: c.description || '',
          image_url: c.image_url || '/images/hero-beauty.jpg',
          enabled: true,
          is_core: false,
          show_in_nav: true,
          show_on_home: true,
          sort_order: i + 1,
        })),
        custom_categories: [],
      };
    } else {
      const parsed = row ? JSON.parse(row.value) : {};
      if (!isClothingStore) {
        resolved = {
          is_multi_category: true,
          men_enabled: false,
          women_enabled: false,
          segments: Array.isArray(parsed.segments) ? parsed.segments.filter(s => s && !['men', 'women'].includes(s.slug)) : [],
          custom_categories: Array.isArray(parsed.custom_categories) ? parsed.custom_categories : [],
        };
      } else {
        resolved = normalizeCategorySettings(parsed);
      }
    }
    _catSettingsCache.set(effBizId, { data: resolved, fetchedAt: now });
    return resolved;
  } catch {
    if (effBizId === 1) return normalizeCategorySettings(DEFAULT_CATEGORY_SETTINGS);
    return { is_multi_category: true, men_enabled: false, women_enabled: false, segments: [], custom_categories: [] };
  }
}

const getCategorySettings = async (req, res) => {
  try {
    const businessId = getScopedBusinessId(req);
    const data = await getResolvedCategorySettings(businessId);
    return res.json(data);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const updateCategorySettings = async (req, res) => {
  const businessId = getScopedBusinessId(req);
  const current = await getResolvedCategorySettings(businessId);
  const merged = normalizeCategorySettings(current, req.body || {});
  try {
    if (businessId) {
      await pool.query(
        `INSERT INTO src_homepage_settings (business_id, key, value, updated_at)
         VALUES ($1, 'category_settings', $2, NOW())
         ON CONFLICT (business_id, key) DO UPDATE SET value=$2, updated_at=NOW()`,
        [businessId, JSON.stringify(merged)]
      );
    } else {
      await pool.query(`DELETE FROM src_homepage_settings WHERE key='category_settings' AND business_id IS NULL`);
      await pool.query(
        `INSERT INTO src_homepage_settings (business_id, key, value, updated_at)
         VALUES (NULL, 'category_settings', $1, NOW())`,
        [JSON.stringify(merged)]
      );
    }
    _catSettingsCache.delete(Number(businessId) || 1);
    await Promise.all([
      invalidate('products:*').catch(() => {}),
      invalidate('categories:*').catch(() => {}),
    ]);
    req.app?.locals?.clearSitemapCache?.();
    res.json({ message: 'Category & segment settings saved', data: merged });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const getBuilderStateCtrl = async (req, res) => {
  try {
    const state = await HomepageContentService.getBuilderState(getScopedBusinessId(req) || 1);
    res.json(state);
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const saveBuilderDraftCtrl = async (req, res) => {
  try {
    const state = await HomepageContentService.saveDraftSections(
      getScopedBusinessId(req) || 1,
      req.body?.sections || [],
      req.user?.id
    );
    res.json({ message: 'Draft saved', ...state });
  } catch (err) { res.status(err.status || 500).json({ message: err.message }); }
};

const publishBuilderDraftCtrl = async (req, res) => {
  try {
    if (Array.isArray(req.body?.sections)) {
      await HomepageContentService.saveDraftSections(
        getScopedBusinessId(req) || 1,
        req.body.sections,
        req.user?.id
      );
    }
    const result = await HomepageContentService.publishDraft(getScopedBusinessId(req) || 1, req.user?.id);
    res.json({ message: 'Homepage published live', ...result });
  } catch (err) { res.status(err.status || 500).json({ message: err.message }); }
};

const discardBuilderDraftCtrl = async (req, res) => {
  try {
    const state = await HomepageContentService.discardDraft(getScopedBusinessId(req) || 1);
    res.json({ message: 'Draft reset to live layout', ...state });
  } catch (err) { res.status(500).json({ message: err.message }); }
};

const duplicateSectionCtrl = async (req, res) => {
  try {
    const duplicated = await HomepageContentService.duplicatePublishedSection(req.params.id, getScopedBusinessId(req) || 1);
    res.status(201).json(duplicated);
  } catch (err) { res.status(err.status || 500).json({ message: err.message }); }
};

module.exports = {
  getBanners, getActiveBanners, getActiveMidBanners, createBanner, updateBanner, deleteBanner, reorderBanners,
  getSections, getActiveSections, createSection, updateSection, deleteSection, reorderSections, duplicateSectionCtrl,
  getBuilderStateCtrl, saveBuilderDraftCtrl, publishBuilderDraftCtrl, discardBuilderDraftCtrl,
  getReels, getActiveReels, createReel, updateReel, deleteReel,
  getSettings, updateSettings,
  getCategorySettings, updateCategorySettings,
  getResolvedCategorySettings,
};
