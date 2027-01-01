import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search, Trash2, Plus, X, Upload, Pencil, Star, CheckSquare, Square,
  Eye, EyeOff, Ruler, Sparkles, Package, Tag, Layers, Image as ImageIcon,
  Truck, Globe, Settings, Check, AlertTriangle, Copy, RefreshCw, Info
} from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import {
  SIZE_MODES,
  RETAIL_SIZE_SYSTEMS,
  ATTRIBUTE_LIBRARY,
  COLOUR_SWATCHES,
  detectPresetForCategory,
  getSizeModeBadge,
} from '../../config/sizeMatrix';

const inp = {
  width: '100%', padding: '9px 12px', fontSize: 13, border: '1.5px solid #e2e8f0',
  borderRadius: 9, outline: 'none', fontFamily: 'inherit', color: '#0f172a', background: '#fff',
  boxSizing: 'border-box',
};
const lbl = { display: 'block', fontSize: 11.5, fontWeight: 700, color: '#334155', marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.04em' };
const cardStyle = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 18, marginBottom: 14 };
const MAX_IMAGES = 30;
const MAX_SIZE_MB = 5;

const BLANK_FORM = {
  title: '',
  description: '',
  product_type: 'individual',
  manufacturer: '',
  category_id: '',
  secondary_category_ids: [],
  mrp: '',
  selling_price: '',
  discount_percent: '',
  purchase_price: '',
  size_mode: 'no_size',
  size_system: 'no_size',
  size_template_id: '',
  size_guide_id: '',
  stock: 20,
  sku: '',
  barcode: '',
  weight_grams: '',
  hsn_code: '',
  gst_rate: '',
  video_url: '',
  tags: '',
  seo_title: '',
  seo_description: '',
  status: 'approved',
  website_visible: true,
  is_featured: false,
  is_trending: false,
};

function makeBlankVariant(overrides = {}) {
  return {
    id: undefined,
    size: 'NO SIZE',
    variant_label: '',
    color: '',
    color_hex: '',
    pack_quantity: '',
    sku: '',
    barcode: '',
    stock: 10,
    mrp: '',
    selling_price: '',
    image_url: '',
    is_available: true,
    attribute_values: {},
    ...overrides,
  };
}

function SectionHeading({ num, icon: Icon, title, subtitle }) {
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 14, paddingBottom: 10, borderBottom: '1px solid #f1f5f9' }}>
      <div style={{ width: 28, height: 28, borderRadius: 8, background: '#f5f0ff', color: '#3B0B59', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12, flexShrink: 0 }}>
        {num}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {Icon && <Icon size={14} color="#3B0B59" />}
          <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800, color: '#0f172a' }}>{title}</h3>
        </div>
        {subtitle && <p style={{ margin: '2px 0 0', fontSize: 12, color: '#64748b' }}>{subtitle}</p>}
      </div>
    </div>
  );
}

export default function AdminProducts() {
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [flagFilter, setFlagFilter] = useState('');
  const [selected, setSelected] = useState(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);

  const [categories, setCategories] = useState([]);
  const [sizeGuides, setSizeGuides] = useState([]);
  const [sizeTemplates, setSizeTemplates] = useState([]);

  // Modal state
  const [showForm, setShowForm] = useState(false);
  const [editProduct, setEditProduct] = useState(null);
  const [form, setForm] = useState(BLANK_FORM);
  const [attributes, setAttributes] = useState({});
  const [customAttrRows, setCustomAttrRows] = useState([]); // [{ key, value }]
  const [specRows, setSpecRows] = useState([]); // [{ key, value }]
  const [variants, setVariants] = useState([makeBlankVariant()]);
  const [selectedSizes, setSelectedSizes] = useState([]);
  const [customSizeInput, setCustomSizeInput] = useState('');
  const [variantAttrKeys, setVariantAttrKeys] = useState([]); // e.g. ['volume'] or ['colour','pack_quantity']
  const [comboAttrKey, setComboAttrKey] = useState('volume');
  const [comboAttrValues, setComboAttrValues] = useState('');
  const [bulkStock, setBulkStock] = useState('');
  const [bulkPrice, setBulkPrice] = useState('');

  // Images state
  const [files, setFiles] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [existingImages, setExistingImages] = useState([]);
  const [primaryIdx, setPrimaryIdx] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const LIMIT = 15;

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setSelected(new Set());
    try {
      const p = new URLSearchParams({ page, limit: LIMIT });
      if (search) p.set('search', search);
      if (statusFilter) p.set('status', statusFilter);
      if (catFilter) p.set('category', catFilter);
      if (flagFilter === 'featured') p.set('featured', 'true');
      if (flagFilter === 'trending') p.set('trending', 'true');
      const res = await api.get(`/admin/products?${p}`);
      setProducts(res.data.products || []);
      setTotal(res.data.total || 0);
    } catch {
      toast.error('Failed to load products');
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, catFilter, flagFilter]);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);
  useEffect(() => { setPage(1); }, [search, statusFilter, catFilter, flagFilter]);

  useEffect(() => {
    Promise.all([
      api.get('/products/categories?include_disabled=true').catch(() => api.get('/products/categories')),
      api.get('/sizes/admin/guides').catch(() => ({ data: [] })),
      api.get('/sizes/admin/templates').catch(() => ({ data: [] })),
    ]).then(([cRes, gRes, tRes]) => {
      setCategories(Array.isArray(cRes.data) ? cRes.data : (cRes.data?.categories || []));
      setSizeGuides(Array.isArray(gRes.data) ? gRes.data : []);
      setSizeTemplates(Array.isArray(tRes.data) ? tRes.data : []);
    });
  }, []);

  // Flatten categories with parent grouping for clean dropdown & multi-select
  const flatCategories = useMemo(() => {
    const out = [];
    const byId = new Map(categories.map((c) => [Number(c.id), c]));
    categories.forEach((c) => {
      if (c.subcategories && Array.isArray(c.subcategories)) {
        out.push({ ...c, depth: 0 });
        c.subcategories.forEach((s) => out.push({ ...s, parent_name: c.name, depth: 1 }));
      } else {
        out.push({ ...c, parent_name: c.parent_id ? byId.get(Number(c.parent_id))?.name : null, depth: c.parent_id ? 1 : 0 });
      }
    });
    const seen = new Set();
    return out.filter((c) => {
      const k = Number(c.id);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [categories]);

  const activeCategory = useMemo(
    () => flatCategories.find((c) => String(c.id) === String(form.category_id)),
    [flatCategories, form.category_id]
  );

  const detectedPreset = useMemo(
    () => detectPresetForCategory(activeCategory?.slug || '', activeCategory?.name || '', form.title),
    [activeCategory, form.title]
  );

  const suggestedAttrDefs = useMemo(
    () => detectedPreset.attrs.map((k) => ATTRIBUTE_LIBRARY[k]).filter(Boolean),
    [detectedPreset]
  );

  const activeSizeSysObj = RETAIL_SIZE_SYSTEMS[form.size_system] || RETAIL_SIZE_SYSTEMS.no_size;

  // Apply category preset automatically when creating a new product & changing category
  const applyCategoryPreset = (catId) => {
    const cat = flatCategories.find((c) => String(c.id) === String(catId));
    const preset = detectPresetForCategory(cat?.slug || '', cat?.name || '', form.title);
    const sys = RETAIL_SIZE_SYSTEMS[preset.system] || RETAIL_SIZE_SYSTEMS.no_size;
    const guide = preset.guideSlug ? sizeGuides.find((g) => g.category_slug === preset.guideSlug) : null;

    setForm((prev) => ({
      ...prev,
      category_id: catId,
      size_mode: preset.mode,
      size_system: preset.system,
      size_guide_id: guide ? String(guide.id) : '',
    }));

    if (preset.mode === 'multiple_sizes') {
      const defSizes = sys.suggested.slice(0, 5);
      setSelectedSizes(defSizes);
      setVariants(defSizes.map((sz) => makeBlankVariant({ size: sz, stock: 10 })));
    } else if (preset.mode === 'free_size') {
      setSelectedSizes(['FREE SIZE']);
      setVariants([makeBlankVariant({ size: 'FREE SIZE', stock: Number(form.stock || 15) })]);
    } else if (preset.mode === 'standard_size') {
      setSelectedSizes(['STANDARD SIZE']);
      setVariants([makeBlankVariant({ size: 'STANDARD SIZE', stock: Number(form.stock || 15) })]);
    } else {
      setSelectedSizes([]);
      setVariants([makeBlankVariant({ size: 'NO SIZE', stock: Number(form.stock || 20) })]);
    }

    // Default helpful attribute generator key for beauty/skincare/hair clips
    if (preset.attrs.includes('volume')) setComboAttrKey('volume');
    else if (preset.attrs.includes('pack_quantity')) setComboAttrKey('pack_quantity');
    else setComboAttrKey('colour');
  };

  const handleSizeModeChange = (mode) => {
    let nextSystem = form.size_system;
    if (mode === 'no_size') nextSystem = 'no_size';
    else if (mode === 'free_size') nextSystem = 'free_size';
    else if (mode === 'standard_size') nextSystem = 'standard_size';
    else if (mode === 'custom_size') nextSystem = 'custom';
    else if (['no_size', 'free_size', 'standard_size', 'custom'].includes(nextSystem)) {
      nextSystem = detectedPreset.mode === 'multiple_sizes' ? detectedPreset.system : 'bangle_size';
    }

    setForm((prev) => ({ ...prev, size_mode: mode, size_system: nextSystem }));
    if (mode === 'no_size') {
      setSelectedSizes([]);
      setVariants([makeBlankVariant({ size: 'NO SIZE', stock: Number(form.stock || 20) })]);
    } else if (mode === 'free_size') {
      setSelectedSizes(['FREE SIZE']);
      setVariants([makeBlankVariant({ size: 'FREE SIZE', stock: Number(form.stock || 15) })]);
    } else if (mode === 'standard_size') {
      setSelectedSizes(['STANDARD SIZE']);
      setVariants([makeBlankVariant({ size: 'STANDARD SIZE', stock: Number(form.stock || 15) })]);
    } else if (mode === 'multiple_sizes') {
      const sys = RETAIL_SIZE_SYSTEMS[nextSystem] || RETAIL_SIZE_SYSTEMS.bangle_size;
      setSelectedSizes(sys.suggested);
      setVariants(sys.suggested.map((sz) => makeBlankVariant({ size: sz, stock: 10 })));
    }
  };

  const toggleSizeChip = (sz) => {
    const exists = selectedSizes.includes(sz);
    const next = exists ? selectedSizes.filter((s) => s !== sz) : [...selectedSizes, sz];
    setSelectedSizes(next);
    if (exists) {
      setVariants((prev) => prev.filter((v) => v.size !== sz));
    } else {
      setVariants((prev) => [...prev.filter((v) => v.size !== 'NO SIZE'), makeBlankVariant({ size: sz, stock: 10 })]);
    }
  };

  const addCustomSize = () => {
    const val = customSizeInput.trim();
    if (!val) return;
    if (!selectedSizes.includes(val)) {
      setSelectedSizes((prev) => [...prev, val]);
      setVariants((prev) => [...prev.filter((v) => v.size !== 'NO SIZE'), makeBlankVariant({ size: val, stock: 10 })]);
    }
    setCustomSizeInput('');
  };

  const generateAttributeVariants = () => {
    const values = comboAttrValues.split(',').map((s) => s.trim()).filter(Boolean);
    if (!values.length) { toast.error('Enter comma-separated values (e.g. 30 ml, 50 ml, 100 ml)'); return; }
    const def = ATTRIBUTE_LIBRARY[comboAttrKey];
    const baseSize = form.size_mode === 'free_size' ? 'FREE SIZE' : (form.size_mode === 'standard_size' ? 'STANDARD SIZE' : 'NO SIZE');
    const newVars = values.map((val) => {
      const attrObj = { [comboAttrKey]: val };
      return makeBlankVariant({
        size: baseSize,
        variant_label: val,
        color: comboAttrKey === 'colour' ? val : '',
        color_hex: comboAttrKey === 'colour' ? (COLOUR_SWATCHES.find((c) => c.name.toLowerCase() === val.toLowerCase())?.hex || '') : '',
        stock: 10,
        attribute_values: attrObj,
      });
    });
    setVariants((prev) => {
      const existingSingleEmpty = prev.length === 1 && !prev[0].variant_label && Object.keys(prev[0].attribute_values || {}).length === 0;
      return existingSingleEmpty ? newVars : [...prev, ...newVars];
    });
    setVariantAttrKeys((prev) => (prev.includes(comboAttrKey) ? prev : [...prev, comboAttrKey]));
    setComboAttrValues('');
    toast.success(`Added ${newVars.length} ${def?.label || comboAttrKey} variant(s)`);
  };

  const applyBulkToVariants = () => {
    setVariants((prev) => prev.map((v) => ({
      ...v,
      ...(bulkStock !== '' ? { stock: Math.max(0, Number(bulkStock)) } : {}),
      ...(bulkPrice !== '' ? { selling_price: Number(bulkPrice) } : {}),
    })));
    toast.success('Updated all variant rows');
  };

  const openCreate = () => {
    setEditProduct(null);
    setForm(BLANK_FORM);
    setAttributes({});
    setCustomAttrRows([]);
    setSpecRows([]);
    setVariants([makeBlankVariant({ size: 'NO SIZE', stock: 20 })]);
    setSelectedSizes([]);
    setVariantAttrKeys([]);
    setFiles([]);
    setPreviews([]);
    setExistingImages([]);
    setPrimaryIdx(0);
    setShowForm(true);
  };

  const openEdit = async (prod) => {
    try {
      const res = await api.get(`/products/${prod.id}`);
      const p = res.data;
      setEditProduct(p);
      const mrp = Number(p.mrp || p.price || 0);
      const disc = Number(p.discount_percent || 0);
      const sell = disc > 0 ? Math.round(mrp * (1 - disc / 100)) : mrp;
      const mode = p.size_mode || (['no_size', 'free_size', 'standard_size'].includes(p.size_system) ? p.size_system : (p.variants?.length > 1 ? 'multiple_sizes' : 'no_size'));
      setForm({
        title: p.title || '',
        description: p.description || '',
        product_type: p.product_type || 'individual',
        manufacturer: p.manufacturer || '',
        category_id: p.category_id ? String(p.category_id) : '',
        secondary_category_ids: Array.isArray(p.secondary_category_ids) ? p.secondary_category_ids.map(String) : [],
        mrp: mrp ? String(mrp) : '',
        selling_price: sell ? String(sell) : '',
        discount_percent: disc ? String(disc) : '0',
        purchase_price: p.purchase_price ?? '',
        size_mode: mode,
        size_system: p.size_system || mode,
        size_template_id: p.size_template_id ? String(p.size_template_id) : '',
        size_guide_id: p.size_guide_id ? String(p.size_guide_id) : '',
        stock: p.variants?.[0]?.stock ?? 10,
        sku: p.sku || '',
        barcode: p.barcode || '',
        weight_grams: p.weight_grams ?? '',
        hsn_code: p.hsn_code || '',
        gst_rate: p.gst_rate ?? '',
        video_url: p.video_url || '',
        tags: Array.isArray(p.tags) ? p.tags.join(', ') : '',
        seo_title: p.seo_meta?.title || '',
        seo_description: p.seo_meta?.description || '',
        status: p.status || 'approved',
        website_visible: p.website_visible !== false,
        is_featured: Boolean(p.is_featured),
        is_trending: Boolean(p.is_trending),
      });
      setAttributes(p.attributes && typeof p.attributes === 'object' ? p.attributes : {});
      setCustomAttrRows(
        p.custom_attributes && typeof p.custom_attributes === 'object'
          ? Object.entries(p.custom_attributes).map(([key, value]) => ({ key, value: String(value ?? '') }))
          : []
      );
      setSpecRows(
        p.specifications && typeof p.specifications === 'object'
          ? Object.entries(p.specifications).map(([key, value]) => ({ key, value: String(value ?? '') }))
          : []
      );
      const vars = (p.variants || []).map((v) => ({
        id: v.id,
        size: v.size || 'NO SIZE',
        variant_label: v.variant_label || '',
        color: v.color || '',
        color_hex: v.color_hex || '',
        pack_quantity: v.pack_quantity ?? '',
        sku: v.sku || '',
        barcode: v.barcode || '',
        stock: Number(v.stock ?? 0),
        mrp: v.raw_mrp ?? '',
        selling_price: v.raw_selling_price ?? '',
        image_url: v.image_url || '',
        is_available: v.is_available !== false,
        attribute_values: v.attribute_values && typeof v.attribute_values === 'object' ? v.attribute_values : {},
      }));
      setVariants(vars.length ? vars : [makeBlankVariant()]);
      setSelectedSizes([...new Set(vars.map((v) => v.size).filter((s) => s && !['NO SIZE', 'FREE SIZE', 'STANDARD SIZE'].includes(s)))]);
      setVariantAttrKeys(Array.isArray(p.variant_attributes) ? p.variant_attributes : []);
      setExistingImages(p.images || []);
      setFiles([]);
      setPreviews([]);
      setPrimaryIdx(0);
      setShowForm(true);
    } catch {
      toast.error('Could not load full product details');
    }
  };

  const handleFiles = (fileList) => {
    const incoming = Array.from(fileList || []).filter((f) => {
      if (!f.type.startsWith('image/')) { toast.error(`${f.name} is not an image`); return false; }
      if (f.size > MAX_SIZE_MB * 1024 * 1024) { toast.error(`${f.name} exceeds ${MAX_SIZE_MB}MB`); return false; }
      return true;
    });
    const remaining = MAX_IMAGES - existingImages.length - files.length;
    const toAdd = incoming.slice(0, Math.max(0, remaining));
    if (!toAdd.length) return;
    setFiles((prev) => [...prev, ...toAdd]);
    setPreviews((prev) => [...prev, ...toAdd.map((f) => URL.createObjectURL(f))]);
  };

  const computedDiscount = useMemo(() => {
    const mrp = Number(form.mrp || 0);
    const sell = Number(form.selling_price || 0);
    if (mrp > 0 && sell > 0 && mrp > sell) return Math.round(((mrp - sell) / mrp) * 100);
    return Number(form.discount_percent || 0);
  }, [form.mrp, form.selling_price, form.discount_percent]);

  const totalVariantStock = useMemo(
    () => variants.reduce((s, v) => s + (v.is_available !== false ? Number(v.stock || 0) : 0), 0),
    [variants]
  );

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) { toast.error('Product name is required'); return; }
    const effPrice = Number(form.mrp || form.selling_price || 0);
    if (!effPrice || effPrice <= 0) { toast.error('Valid MRP or Selling Price is required'); return; }
    if (!editProduct && !files.length && !existingImages.length) {
      toast.error('Please upload at least one product image');
      return;
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('title', form.title.trim());
      fd.append('description', form.description || '');
      fd.append('product_type', form.product_type);
      fd.append('manufacturer', form.manufacturer || '');
      if (form.category_id) fd.append('category_id', form.category_id);
      fd.append('secondary_category_ids', JSON.stringify(form.secondary_category_ids.map(Number).filter(Boolean)));
      fd.append('price', String(effPrice));
      fd.append('mrp', String(effPrice));
      if (form.selling_price) fd.append('selling_price', String(Number(form.selling_price)));
      fd.append('discount_percent', String(computedDiscount));
      if (form.purchase_price !== '') fd.append('purchase_price', String(Number(form.purchase_price)));
      fd.append('size_mode', form.size_mode);
      fd.append('size_system', form.size_system);
      if (form.size_template_id) fd.append('size_template_id', form.size_template_id);
      fd.append('size_guide_id', form.size_guide_id || '');
      fd.append('variant_attributes', JSON.stringify(variantAttrKeys));
      fd.append('sku', form.sku || '');
      fd.append('barcode', form.barcode || '');
      if (form.weight_grams !== '') fd.append('weight_grams', String(Number(form.weight_grams)));
      fd.append('hsn_code', form.hsn_code || '');
      if (form.gst_rate !== '') fd.append('gst_rate', String(Number(form.gst_rate)));
      fd.append('video_url', form.video_url || '');
      fd.append('tags', JSON.stringify(form.tags.split(',').map((t) => t.trim()).filter(Boolean)));
      fd.append('seo_meta', JSON.stringify({ title: form.seo_title, description: form.seo_description }));
      fd.append('status', form.status);
      fd.append('website_visible', String(form.website_visible));
      fd.append('is_featured', String(form.is_featured));
      fd.append('is_trending', String(form.is_trending));

      const cleanCustomAttrs = {};
      customAttrRows.forEach((r) => { if (r.key.trim()) cleanCustomAttrs[r.key.trim()] = r.value.trim(); });
      fd.append('attributes', JSON.stringify(attributes));
      fd.append('custom_attributes', JSON.stringify(cleanCustomAttrs));

      const cleanSpecs = {};
      specRows.forEach((r) => { if (r.key.trim()) cleanSpecs[r.key.trim()] = r.value.trim(); });
      fd.append('specifications', JSON.stringify(cleanSpecs));

      // Variants payload
      const normalizedVariants = (form.size_mode === 'no_size' && variants.length === 1 && !variants[0].variant_label && Object.keys(variants[0].attribute_values || {}).length === 0)
        ? [{ ...variants[0], size: 'NO SIZE', stock: Number(form.stock || 0), sku: form.sku || variants[0].sku || '' }]
        : variants.map((v) => ({
            ...v,
            size: v.size || (form.size_mode === 'free_size' ? 'FREE SIZE' : form.size_mode === 'standard_size' ? 'STANDARD SIZE' : 'NO SIZE'),
            stock: Math.max(0, Number(v.stock || 0)),
          }));
      fd.append('variants', JSON.stringify(normalizedVariants));

      if (editProduct) {
        fd.append('existing_images', JSON.stringify(existingImages.map((img, i) => ({
          id: img.id,
          is_primary: i === primaryIdx,
          sort_order: i,
        }))));
      }

      files.forEach((f) => fd.append('images', f));

      if (editProduct) {
        await api.put(`/products/${editProduct.id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Product updated successfully!');
      } else {
        await api.post('/products', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Product published to Shiv Novelty NX!');
      }

      setShowForm(false);
      fetchProducts();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this product?')) return;
    try {
      await api.delete(`/products/${id}`);
      toast.success('Product deleted');
      fetchProducts();
    } catch { toast.error('Delete failed'); }
  };

  const handleBulkAction = async (action) => {
    if (!selected.size) return;
    setBulkLoading(true);
    try {
      await Promise.all([...selected].map((id) => {
        if (action === 'feature') return api.put(`/products/${id}`, { is_featured: true });
        if (action === 'trending') return api.put(`/products/${id}`, { is_trending: true });
        if (action === 'hide') return api.put(`/products/${id}`, { website_visible: false });
        if (action === 'show') return api.put(`/products/${id}`, { website_visible: true });
        if (action === 'delete') return api.delete(`/products/${id}`);
        return Promise.resolve();
      }));
      toast.success('Bulk action complete');
      fetchProducts();
    } catch {
      toast.error('Some updates failed');
    } finally {
      setBulkLoading(false);
    }
  };

  const previewImage = previews[0] || existingImages[primaryIdx]?.image_url || existingImages[0]?.image_url || null;
  const previewPrice = Number(form.selling_price || form.mrp || 0);
  const previewMrp = Number(form.mrp || form.selling_price || 0);

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1440, margin: '0 auto' }}>
      {/* Top Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: '#0F2142' }}>Product Catalog &amp; Variant Manager</h1>
          <p style={{ margin: '3px 0 0', fontSize: 12.5, color: '#64748b' }}>
            Universal multi-category retail manager — {total} product(s) in Shiv Novelty NX (Zero clothing size restrictions)
          </p>
        </div>
        <button onClick={openCreate}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 7, background: '#3B0B59', color: '#fff', border: 'none', borderRadius: 10, padding: '10px 18px', fontWeight: 800, fontSize: 13, cursor: 'pointer', boxShadow: '0 4px 12px rgba(59,11,89,0.25)' }}>
          <Plus size={16} /> Add New Product
        </button>
      </div>

      {/* Filters */}
      <div style={{ ...cardStyle, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: 14 }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by product name, SKU or barcode..." style={{ ...inp, paddingLeft: 34 }} />
        </div>
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} style={{ ...inp, width: 'auto', minWidth: 170 }}>
          <option value="">All Categories</option>
          {flatCategories.map((c) => <option key={c.id} value={c.slug}>{c.depth ? `— ${c.name}` : c.name}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ ...inp, width: 'auto', minWidth: 130 }}>
          <option value="">All Status</option>
          <option value="approved">Live / Approved</option>
          <option value="draft">Draft</option>
          <option value="hidden">Hidden</option>
        </select>
        <select value={flagFilter} onChange={(e) => setFlagFilter(e.target.value)} style={{ ...inp, width: 'auto', minWidth: 140 }}>
          <option value="">All Collections</option>
          <option value="featured">Featured Only</option>
          <option value="trending">Trending Only</option>
        </select>
        <button onClick={fetchProducts} style={{ ...inp, width: 'auto', display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', fontWeight: 700 }}>
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* Bulk Action Bar */}
      {selected.size > 0 && (
        <div style={{ background: '#0F2142', color: '#fff', borderRadius: 12, padding: '10px 16px', marginBottom: 14, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 800 }}>{selected.size} selected</span>
          <button disabled={bulkLoading} onClick={() => handleBulkAction('feature')} style={{ padding: '5px 11px', borderRadius: 7, border: 'none', background: '#f59e0b', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Mark Featured</button>
          <button disabled={bulkLoading} onClick={() => handleBulkAction('trending')} style={{ padding: '5px 11px', borderRadius: 7, border: 'none', background: '#ec4899', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Mark Trending</button>
          <button disabled={bulkLoading} onClick={() => handleBulkAction('show')} style={{ padding: '5px 11px', borderRadius: 7, border: 'none', background: '#10b981', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Show</button>
          <button disabled={bulkLoading} onClick={() => handleBulkAction('hide')} style={{ padding: '5px 11px', borderRadius: 7, border: 'none', background: '#64748b', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Hide</button>
          <button disabled={bulkLoading} onClick={() => handleBulkAction('delete')} style={{ padding: '5px 11px', borderRadius: 7, border: 'none', background: '#dc2626', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>Delete</button>
        </div>
      )}

      {/* Products Table */}
      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569', fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                <th style={{ padding: '12px 14px', width: 36 }}>
                  <button onClick={() => setSelected(selected.size === products.length && products.length ? new Set() : new Set(products.map((p) => p.id)))}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#475569', padding: 0 }}>
                    {selected.size === products.length && products.length ? <CheckSquare size={16} /> : <Square size={16} />}
                  </button>
                </th>
                <th style={{ padding: '12px 14px' }}>Product</th>
                <th style={{ padding: '12px 14px' }}>Category</th>
                <th style={{ padding: '12px 14px' }}>Size Mode</th>
                <th style={{ padding: '12px 14px' }}>Price</th>
                <th style={{ padding: '12px 14px' }}>Stock</th>
                <th style={{ padding: '12px 14px' }}>Status</th>
                <th style={{ padding: '12px 14px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>Loading products…</td></tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: 48, textAlign: 'center' }}>
                    <Package size={36} color="#cbd5e1" style={{ marginBottom: 8 }} />
                    <p style={{ margin: 0, fontWeight: 700, color: '#334155' }}>No products found</p>
                    <p style={{ margin: '4px 0 14px', fontSize: 12.5, color: '#64748b' }}>Add your first hair accessory, jewellery piece, skincare item, belt, watch or gadget.</p>
                    <button onClick={openCreate} style={{ background: '#3B0B59', color: '#fff', border: 'none', borderRadius: 9, padding: '9px 16px', fontWeight: 700, cursor: 'pointer' }}>+ Add Product</button>
                  </td>
                </tr>
              ) : products.map((p) => {
                const disc = Number(p.discount_percent || 0);
                const mrp = Number(p.mrp || p.price || 0);
                const sell = disc > 0 ? Math.round(mrp * (1 - disc / 100)) : mrp;
                const stk = Number(p.total_stock ?? 0);
                return (
                  <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '10px 14px' }}>
                      <button onClick={() => setSelected((prev) => { const n = new Set(prev); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n; })}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#475569', padding: 0 }}>
                        {selected.has(p.id) ? <CheckSquare size={16} color="#3B0B59" /> : <Square size={16} />}
                      </button>
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {p.primary_image ? (
                          <img src={p.primary_image} alt={p.title} style={{ width: 44, height: 44, borderRadius: 8, objectFit: 'cover', border: '1px solid #e2e8f0' }} />
                        ) : (
                          <div style={{ width: 44, height: 44, borderRadius: 8, background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ImageIcon size={16} color="#94a3b8" /></div>
                        )}
                        <div>
                          <div style={{ fontWeight: 700, color: '#0f172a', maxWidth: 260 }}>{p.title}</div>
                          <div style={{ fontSize: 11.5, color: '#64748b' }}>SKU: {p.sku || p.product_code || `ID-${p.id}`}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '10px 14px', color: '#334155' }}>{p.category_name || '—'}</td>
                    <td style={{ padding: '10px 14px' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: '#f5f0ff', color: '#3B0B59', border: '1px solid #e9d5ff' }}>
                        {getSizeModeBadge(p.size_mode || (p.size_system === 'free_size' ? 'free_size' : p.size_system === 'standard_size' ? 'standard_size' : 'no_size'))}
                      </span>
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <span style={{ fontWeight: 800, color: '#0f172a' }}>₹{sell}</span>
                      {disc > 0 && <span style={{ fontSize: 11, color: '#94a3b8', textDecoration: 'line-through', marginLeft: 5 }}>₹{mrp}</span>}
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <span style={{ fontWeight: 700, color: stk <= 0 ? '#dc2626' : stk <= 5 ? '#d97706' : '#059669' }}>
                        {stk <= 0 ? 'Out of Stock' : stk}
                      </span>
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 999, background: p.website_visible === false ? '#f1f5f9' : '#ecfdf5', color: p.website_visible === false ? '#64748b' : '#047857' }}>
                        {p.website_visible === false ? 'Hidden' : (p.status || 'approved')}
                      </span>
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button onClick={() => openEdit(p)} style={{ background: '#f1f5f9', border: 'none', borderRadius: 7, padding: '6px 9px', cursor: 'pointer', marginRight: 5 }} title="Edit"><Pencil size={14} color="#0F2142" /></button>
                      <button onClick={() => handleDelete(p.id)} style={{ background: '#fef2f2', border: 'none', borderRadius: 7, padding: '6px 9px', cursor: 'pointer' }} title="Delete"><Trash2 size={14} color="#dc2626" /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {total > LIMIT && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderTop: '1px solid #f1f5f9', fontSize: 12.5 }}>
            <span style={{ color: '#64748b' }}>Page {page} of {Math.ceil(total / LIMIT)}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} style={{ padding: '5px 12px', borderRadius: 7, border: '1px solid #e2e8f0', background: '#fff', cursor: page <= 1 ? 'not-allowed' : 'pointer' }}>Prev</button>
              <button disabled={page >= Math.ceil(total / LIMIT)} onClick={() => setPage((p) => p + 1)} style={{ padding: '5px 12px', borderRadius: 7, border: '1px solid #e2e8f0', background: '#fff', cursor: 'pointer' }}>Next</button>
            </div>
          </div>
        )}
      </div>

      {/* ════════ 12-SECTION UNIVERSAL PRODUCT CREATION / EDIT MODAL ════════ */}
      {showForm && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.62)', zIndex: 1000, display: 'flex', justifyContent: 'center', alignItems: 'flex-start', overflowY: 'auto', padding: '20px 12px' }}>
          <form onSubmit={handleSave} style={{ width: '100%', maxWidth: 1280, background: '#f8fafc', borderRadius: 18, overflow: 'hidden', boxShadow: '0 24px 60px rgba(0,0,0,0.35)' }}>
            {/* Header */}
            <div style={{ background: '#0F2142', color: '#fff', padding: '16px 22px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'sticky', top: 0, zIndex: 10 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>{editProduct ? `Edit Product — ${editProduct.title}` : 'Add New Product'}</h2>
                <p style={{ margin: '2px 0 0', fontSize: 12, color: '#cbd5e1' }}>
                  Detected Preset: <strong style={{ color: '#f9a8d4' }}>{detectedPreset.label}</strong> · Mode: <strong style={{ color: '#fde68a' }}>{getSizeModeBadge(form.size_mode)}</strong>
                </p>
              </div>
              <button type="button" onClick={() => setShowForm(false)} style={{ width: 34, height: 34, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,0.14)', color: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 310px', gap: 16, padding: 18 }} className="snnx-admin-grid">
              {/* Left Column: 12 Sections */}
              <div>
                {/* 1. Basic Information */}
                <div style={cardStyle}>
                  <SectionHeading num="1" icon={Package} title="Basic Information" subtitle="Product name, description, product type and brand/manufacturer" />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={lbl}>Product Name *</label>
                      <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Pearl Butterfly Claw Clip (Set of 4)" style={inp} required />
                    </div>
                    <div style={{ gridColumn: '1 / -1' }}>
                      <label style={lbl}>Description</label>
                      <textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Highlight features, materials, usage and what's in the box..." style={{ ...inp, resize: 'vertical' }} />
                    </div>
                    <div>
                      <label style={lbl}>Product Type</label>
                      <select value={form.product_type} onChange={(e) => setForm({ ...form, product_type: e.target.value })} style={inp}>
                        <option value="individual">Individual Product</option>
                        <option value="bundle">Bundle / Set</option>
                        <option value="combo">Combo Offer</option>
                        <option value="multipack">Multipack</option>
                      </select>
                    </div>
                    <div>
                      <label style={lbl}>Brand / Manufacturer</label>
                      <input value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} placeholder="e.g. Shiv Novelty NX, Lakme" style={inp} />
                    </div>
                  </div>
                </div>

                {/* 2. Product Images */}
                <div style={cardStyle}>
                  <SectionHeading num="2" icon={ImageIcon} title="Product Images & Video" subtitle="Upload up to 30 crisp product photos. First/starred image is the primary photo." />
                  <div
                    onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                    onDragLeave={() => setDragOver(false)}
                    onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files); }}
                    style={{ border: `2px dashed ${dragOver ? '#3B0B59' : '#cbd5e1'}`, borderRadius: 12, padding: 18, textAlign: 'center', background: dragOver ? '#faf5ff' : '#f8fafc', marginBottom: 12 }}>
                    <Upload size={22} color="#3B0B59" style={{ marginBottom: 6 }} />
                    <p style={{ margin: '0 0 8px', fontSize: 13, fontWeight: 700, color: '#0f172a' }}>Drag &amp; drop product photos or browse</p>
                    <label style={{ display: 'inline-block', padding: '7px 14px', borderRadius: 8, background: '#3B0B59', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                      Choose Photos
                      <input type="file" multiple accept="image/*" onChange={(e) => handleFiles(e.target.files)} style={{ display: 'none' }} />
                    </label>
                  </div>
                  {(existingImages.length > 0 || previews.length > 0) && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                      {existingImages.map((img, i) => (
                        <div key={img.id} style={{ position: 'relative', width: 76, height: 76, borderRadius: 10, overflow: 'hidden', border: i === primaryIdx ? '2.5px solid #3B0B59' : '1px solid #cbd5e1' }}>
                          <img src={img.image_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          <button type="button" onClick={() => setPrimaryIdx(i)} style={{ position: 'absolute', bottom: 3, left: 3, border: 'none', borderRadius: 4, background: i === primaryIdx ? '#3B0B59' : 'rgba(0,0,0,0.55)', color: '#fff', fontSize: 9, padding: '2px 4px', cursor: 'pointer' }}>
                            {i === primaryIdx ? 'Main' : 'Set'}
                          </button>
                          <button type="button" onClick={() => setExistingImages((prev) => prev.filter((_, idx) => idx !== i))} style={{ position: 'absolute', top: 2, right: 2, border: 'none', borderRadius: '50%', background: 'rgba(220,38,38,0.9)', color: '#fff', width: 18, height: 18, cursor: 'pointer', padding: 0 }}>×</button>
                        </div>
                      ))}
                      {previews.map((src, i) => (
                        <div key={src} style={{ position: 'relative', width: 76, height: 76, borderRadius: 10, overflow: 'hidden', border: '1.5px solid #10b981' }}>
                          <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          <button type="button" onClick={() => { setFiles((p) => p.filter((_, idx) => idx !== i)); setPreviews((p) => p.filter((_, idx) => idx !== i)); }} style={{ position: 'absolute', top: 2, right: 2, border: 'none', borderRadius: '50%', background: 'rgba(220,38,38,0.9)', color: '#fff', width: 18, height: 18, cursor: 'pointer', padding: 0 }}>×</button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div>
                    <label style={lbl}>Product Video URL (Optional)</label>
                    <input value={form.video_url} onChange={(e) => setForm({ ...form, video_url: e.target.value })} placeholder="https://..." style={inp} />
                  </div>
                </div>

                {/* 3. Category & Subcategory */}
                <div style={cardStyle}>
                  <SectionHeading num="3" icon={Layers} title="Category & Subcategory" subtitle="Selecting a category automatically configures the right size mode, attributes and size guide." />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                    <div>
                      <label style={lbl}>Primary Category *</label>
                      <select
                        value={form.category_id}
                        onChange={(e) => editProduct ? setForm({ ...form, category_id: e.target.value }) : applyCategoryPreset(e.target.value)}
                        style={inp}>
                        <option value="">Select Category…</option>
                        {flatCategories.map((c) => (
                          <option key={c.id} value={c.id}>{c.depth ? `↳ ${c.name} (${c.parent_name || ''})` : `■ ${c.name}`}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={lbl}>Apply Preset Now</label>
                      <button type="button" onClick={() => applyCategoryPreset(form.category_id)}
                        style={{ ...inp, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: '#faf5ff', color: '#3B0B59', borderColor: '#d8b4fe', fontWeight: 700, cursor: 'pointer' }}>
                        <Sparkles size={14} /> Auto-Configure for {detectedPreset.label}
                      </button>
                    </div>
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <label style={lbl}>Additional Categories (Multi-Category Assignment)</label>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, maxHeight: 110, overflowY: 'auto', padding: 8, background: '#f8fafc', borderRadius: 9, border: '1px solid #e2e8f0' }}>
                      {flatCategories.slice(0, 40).map((c) => {
                        const checked = form.secondary_category_ids.includes(String(c.id));
                        return (
                          <button type="button" key={c.id}
                            onClick={() => setForm((prev) => ({
                              ...prev,
                              secondary_category_ids: checked
                                ? prev.secondary_category_ids.filter((x) => x !== String(c.id))
                                : [...prev.secondary_category_ids, String(c.id)],
                            }))}
                            style={{ padding: '3px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, border: '1px solid', borderColor: checked ? '#3B0B59' : '#cbd5e1', background: checked ? '#3B0B59' : '#fff', color: checked ? '#fff' : '#334155', cursor: 'pointer' }}>
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 4. Pricing */}
                <div style={cardStyle}>
                  <SectionHeading num="4" icon={Tag} title="Pricing" subtitle="Set MRP, Selling Price and optional cost price. Discount % auto-calculates." />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
                    <div>
                      <label style={lbl}>MRP (₹) *</label>
                      <input type="number" min="0" step="0.01" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} placeholder="499" style={inp} required />
                    </div>
                    <div>
                      <label style={lbl}>Selling Price (₹)</label>
                      <input type="number" min="0" step="0.01" value={form.selling_price} onChange={(e) => setForm({ ...form, selling_price: e.target.value })} placeholder="299" style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>Discount (%)</label>
                      <input type="number" min="0" max="95" value={computedDiscount} readOnly style={{ ...inp, background: '#f8fafc', fontWeight: 700, color: '#059669' }} />
                    </div>
                    <div>
                      <label style={lbl}>Purchase Cost (₹)</label>
                      <input type="number" min="0" step="0.01" value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: e.target.value })} placeholder="Optional" style={inp} />
                    </div>
                  </div>
                </div>

                {/* 5. Dynamic Product Attributes */}
                <div style={cardStyle}>
                  <SectionHeading num="5" icon={Sparkles} title={`Product Attributes (${detectedPreset.label})`} subtitle="Separate from Size! Volume (ml), Weight (g), Pack Quantity, Material, Colour and Design stay cleanly structured." />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
                    {suggestedAttrDefs.map((def) => (
                      <div key={def.key}>
                        <label style={lbl}>{def.label}</label>
                        {def.type === 'select' ? (
                          <select value={attributes[def.key] || ''} onChange={(e) => setAttributes({ ...attributes, [def.key]: e.target.value })} style={inp}>
                            <option value="">Select {def.label}…</option>
                            {def.options.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                          </select>
                        ) : (
                          <input value={attributes[def.key] || ''} onChange={(e) => setAttributes({ ...attributes, [def.key]: e.target.value })} placeholder={def.placeholder} style={inp} />
                        )}
                      </div>
                    ))}
                  </div>
                  <div style={{ marginTop: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <label style={{ ...lbl, marginBottom: 0 }}>Custom Attributes</label>
                      <button type="button" onClick={() => setCustomAttrRows((p) => [...p, { key: '', value: '' }])} style={{ fontSize: 11.5, fontWeight: 700, color: '#3B0B59', background: '#faf5ff', border: '1px solid #d8b4fe', borderRadius: 6, padding: '3px 9px', cursor: 'pointer' }}>+ Add Custom</button>
                    </div>
                    {customAttrRows.map((row, idx) => (
                      <div key={idx} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
                        <input value={row.key} onChange={(e) => setCustomAttrRows((p) => p.map((r, i) => i === idx ? { ...r, key: e.target.value } : r))} placeholder="Attribute Name (e.g. Finish)" style={{ ...inp, flex: 1 }} />
                        <input value={row.value} onChange={(e) => setCustomAttrRows((p) => p.map((r, i) => i === idx ? { ...r, value: e.target.value } : r))} placeholder="Value (e.g. Matte Gold)" style={{ ...inp, flex: 1 }} />
                        <button type="button" onClick={() => setCustomAttrRows((p) => p.filter((_, i) => i !== idx))} style={{ border: 'none', background: '#fef2f2', color: '#dc2626', borderRadius: 8, padding: '0 10px', cursor: 'pointer' }}>×</button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 6. Size Configuration */}
                <div style={cardStyle}>
                  <SectionHeading num="6" icon={Ruler} title="Size Configuration" subtitle="Universal sizing — no clothing sizes required! Choose No Size for hair clips, cosmetics, gadgets and earrings." />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginBottom: 14 }}>
                    {SIZE_MODES.map((m) => {
                      const active = form.size_mode === m.key;
                      return (
                        <button key={m.key} type="button" onClick={() => handleSizeModeChange(m.key)}
                          style={{ textAlign: 'left', padding: '10px 12px', borderRadius: 10, border: active ? '2px solid #3B0B59' : '1px solid #e2e8f0', background: active ? '#faf5ff' : '#fff', cursor: 'pointer' }}>
                          <div style={{ fontSize: 12.5, fontWeight: 800, color: active ? '#3B0B59' : '#0f172a' }}>{m.label}</div>
                          <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>{m.desc.slice(0, 48)}…</div>
                        </button>
                      );
                    })}
                  </div>

                  {(form.size_mode === 'multiple_sizes' || form.size_mode === 'custom_size') && (
                    <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: 12, marginBottom: 10 }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10, marginBottom: 10 }}>
                        <div>
                          <label style={lbl}>Category Size System</label>
                          <select value={form.size_system} onChange={(e) => {
                            const sysKey = e.target.value;
                            const sys = RETAIL_SIZE_SYSTEMS[sysKey];
                            setForm((p) => ({ ...p, size_system: sysKey }));
                            if (sys?.suggested?.length) {
                              setSelectedSizes(sys.suggested);
                              setVariants(sys.suggested.map((sz) => makeBlankVariant({ size: sz, stock: 10 })));
                            }
                          }} style={inp}>
                            {Object.values(RETAIL_SIZE_SYSTEMS).filter((s) => s.mode === 'multiple_sizes' || s.mode === 'custom_size').map((s) => (
                              <option key={s.key} value={s.key}>{s.label}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label style={lbl}>Optional Size Guide</label>
                          <select value={form.size_guide_id} onChange={(e) => setForm({ ...form, size_guide_id: e.target.value })} style={inp}>
                            <option value="">No Size Guide</option>
                            {sizeGuides.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                          </select>
                        </div>
                      </div>

                      {activeSizeSysObj.all?.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                          {activeSizeSysObj.all.map((sz) => {
                            const on = selectedSizes.includes(sz);
                            return (
                              <button type="button" key={sz} onClick={() => toggleSizeChip(sz)}
                                style={{ padding: '6px 12px', borderRadius: 8, border: on ? '1.5px solid #3B0B59' : '1px solid #cbd5e1', background: on ? '#3B0B59' : '#fff', color: on ? '#fff' : '#0f172a', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>
                                {sz}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div style={{ display: 'flex', gap: 8 }}>
                        <input value={customSizeInput} onChange={(e) => setCustomSizeInput(e.target.value)} placeholder='Add custom size (e.g. 2.12, 42mm, 18")' style={{ ...inp, flex: 1 }} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCustomSize())} />
                        <button type="button" onClick={addCustomSize} style={{ padding: '0 14px', borderRadius: 9, border: 'none', background: '#0F2142', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>+ Add</button>
                      </div>
                    </div>
                  )}

                  {form.size_mode === 'no_size' && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 9, background: '#ecfdf5', border: '1px solid #a7f3d0', fontSize: 12.5, color: '#065f46' }}>
                      <Check size={15} /> Customers see direct <strong>Add to Cart</strong> &amp; <strong>Buy Now</strong> buttons with no size selector. Stock &amp; SKU are still fully tracked.
                    </div>
                  )}
                </div>

                {/* 7. Flexible Product Variants */}
                <div style={cardStyle}>
                  <SectionHeading num="7" icon={Layers} title="Product Variants" subtitle="Add volume (30ml/50ml), pack size (Pack of 2/4), colour or multi-size variants with independent SKU, stock, price & photo." />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', background: '#f8fafc', padding: 10, borderRadius: 10, marginBottom: 12 }}>
                    <div style={{ minWidth: 140 }}>
                      <label style={lbl}>Variant Attribute</label>
                      <select value={comboAttrKey} onChange={(e) => setComboAttrKey(e.target.value)} style={inp}>
                        <option value="volume">Volume (ml)</option>
                        <option value="weight">Weight (g)</option>
                        <option value="pack_quantity">Pack Quantity</option>
                        <option value="colour">Colour</option>
                        <option value="design">Design</option>
                        <option value="material">Material</option>
                        <option value="variant_shade">Shade / Variant</option>
                        <option value="model">Model</option>
                      </select>
                    </div>
                    <div style={{ flex: '1 1 200px' }}>
                      <label style={lbl}>Values (comma-separated)</label>
                      <input value={comboAttrValues} onChange={(e) => setComboAttrValues(e.target.value)} placeholder="e.g. 30 ml, 50 ml, 100 ml" style={inp} />
                    </div>
                    <button type="button" onClick={generateAttributeVariants} style={{ height: 38, padding: '0 14px', borderRadius: 9, border: 'none', background: '#3B0B59', color: '#fff', fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>+ Generate Variants</button>
                  </div>

                  {/* Bulk Edit Row */}
                  {variants.length > 1 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 10, fontSize: 12 }}>
                      <span style={{ fontWeight: 700, color: '#475569' }}>Bulk Apply:</span>
                      <input type="number" value={bulkStock} onChange={(e) => setBulkStock(e.target.value)} placeholder="Stock" style={{ ...inp, width: 90, padding: '5px 8px' }} />
                      <input type="number" value={bulkPrice} onChange={(e) => setBulkPrice(e.target.value)} placeholder="Price ₹" style={{ ...inp, width: 95, padding: '5px 8px' }} />
                      <button type="button" onClick={applyBulkToVariants} style={{ padding: '5px 11px', borderRadius: 7, border: '1px solid #cbd5e1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}>Apply to All</button>
                    </div>
                  )}

                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ background: '#f1f5f9', textAlign: 'left', color: '#475569' }}>
                          <th style={{ padding: '8px 8px' }}>Size</th>
                          <th style={{ padding: '8px 8px' }}>Label / Variant</th>
                          <th style={{ padding: '8px 8px' }}>Colour</th>
                          <th style={{ padding: '8px 8px' }}>SKU</th>
                          <th style={{ padding: '8px 8px' }}>Stock *</th>
                          <th style={{ padding: '8px 8px' }}>Price (₹)</th>
                          <th style={{ padding: '8px 8px' }}>Image URL</th>
                          <th style={{ padding: '8px 6px' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {variants.map((v, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '6px 6px' }}><input value={v.size} onChange={(e) => setVariants((p) => p.map((r, i) => i === idx ? { ...r, size: e.target.value } : r))} style={{ ...inp, padding: '6px 7px', width: 90 }} /></td>
                            <td style={{ padding: '6px 6px' }}><input value={v.variant_label} onChange={(e) => setVariants((p) => p.map((r, i) => i === idx ? { ...r, variant_label: e.target.value } : r))} placeholder="50 ml / Pack 4" style={{ ...inp, padding: '6px 7px', minWidth: 105 }} /></td>
                            <td style={{ padding: '6px 6px' }}><input value={v.color} onChange={(e) => setVariants((p) => p.map((r, i) => i === idx ? { ...r, color: e.target.value } : r))} placeholder="Gold" style={{ ...inp, padding: '6px 7px', width: 90 }} /></td>
                            <td style={{ padding: '6px 6px' }}><input value={v.sku} onChange={(e) => setVariants((p) => p.map((r, i) => i === idx ? { ...r, sku: e.target.value } : r))} placeholder="Auto" style={{ ...inp, padding: '6px 7px', width: 105 }} /></td>
                            <td style={{ padding: '6px 6px' }}><input type="number" min="0" value={v.stock} onChange={(e) => setVariants((p) => p.map((r, i) => i === idx ? { ...r, stock: e.target.value } : r))} style={{ ...inp, padding: '6px 7px', width: 70 }} /></td>
                            <td style={{ padding: '6px 6px' }}><input type="number" min="0" value={v.selling_price} onChange={(e) => setVariants((p) => p.map((r, i) => i === idx ? { ...r, selling_price: e.target.value } : r))} placeholder="Base" style={{ ...inp, padding: '6px 7px', width: 78 }} /></td>
                            <td style={{ padding: '6px 6px' }}><input value={v.image_url} onChange={(e) => setVariants((p) => p.map((r, i) => i === idx ? { ...r, image_url: e.target.value } : r))} placeholder="Optional URL" style={{ ...inp, padding: '6px 7px', minWidth: 110 }} /></td>
                            <td style={{ padding: '6px 4px' }}>
                              {variants.length > 1 && (
                                <button type="button" onClick={() => setVariants((p) => p.filter((_, i) => i !== idx))} style={{ border: 'none', background: '#fef2f2', color: '#dc2626', borderRadius: 6, padding: '5px 7px', cursor: 'pointer' }}>×</button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 8. Inventory */}
                <div style={cardStyle}>
                  <SectionHeading num="8" icon={Package} title="Inventory & Identifiers" subtitle="Track stock cleanly even for No Size products. Leave SKU/Barcode blank for auto-generation." />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
                    <div>
                      <label style={lbl}>{variants.length > 1 ? 'Total Variant Stock' : 'Stock Quantity *'}</label>
                      {variants.length > 1 ? (
                        <input value={totalVariantStock} readOnly style={{ ...inp, background: '#f8fafc', fontWeight: 800, color: '#059669' }} />
                      ) : (
                        <input type="number" min="0" value={form.stock} onChange={(e) => { setForm({ ...form, stock: e.target.value }); setVariants((p) => p.map((v, i) => i === 0 ? { ...v, stock: e.target.value } : v)); }} style={inp} />
                      )}
                    </div>
                    <div>
                      <label style={lbl}>Product SKU</label>
                      <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="Auto-generated if empty" style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>Barcode (EAN-13)</label>
                      <input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="Auto-generated if empty" style={inp} />
                    </div>
                  </div>
                </div>

                {/* 9. Shipping Information */}
                <div style={cardStyle}>
                  <SectionHeading num="9" icon={Truck} title="Shipping Information" subtitle="Weight & HSN for courier labels. GST Rate is optional (Shiv Novelty NX defaults to non-GST retail mode)." />
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
                    <div>
                      <label style={lbl}>Package Weight (g)</label>
                      <input type="number" min="0" value={form.weight_grams} onChange={(e) => setForm({ ...form, weight_grams: e.target.value })} placeholder="e.g. 120" style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>HSN / SAC Code</label>
                      <input value={form.hsn_code} onChange={(e) => setForm({ ...form, hsn_code: e.target.value })} placeholder="e.g. 7117" style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>GST Rate % (Optional)</label>
                      <input type="number" min="0" max="28" value={form.gst_rate} onChange={(e) => setForm({ ...form, gst_rate: e.target.value })} placeholder="Optional" style={inp} />
                    </div>
                  </div>
                </div>

                {/* 10. Product Specifications */}
                <div style={cardStyle}>
                  <SectionHeading num="10" icon={Info} title="Product Specifications" subtitle="Key-value specs displayed in the Product Detail table (e.g. Origin, Care, Dimensions, Warranty)." />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
                    <button type="button" onClick={() => setSpecRows((p) => [...p, { key: '', value: '' }])} style={{ fontSize: 11.5, fontWeight: 700, color: '#3B0B59', background: '#faf5ff', border: '1px solid #d8b4fe', borderRadius: 7, padding: '4px 10px', cursor: 'pointer' }}>+ Add Specification</button>
                  </div>
                  {specRows.length === 0 && <p style={{ margin: 0, fontSize: 12, color: '#94a3b8' }}>No specifications added yet.</p>}
                  {specRows.map((row, idx) => (
                    <div key={idx} style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
                      <input value={row.key} onChange={(e) => setSpecRows((p) => p.map((r, i) => i === idx ? { ...r, key: e.target.value } : r))} placeholder="Spec Name (e.g. Country of Origin)" style={{ ...inp, flex: 1 }} />
                      <input value={row.value} onChange={(e) => setSpecRows((p) => p.map((r, i) => i === idx ? { ...r, value: e.target.value } : r))} placeholder="Value (e.g. India)" style={{ ...inp, flex: 1 }} />
                      <button type="button" onClick={() => setSpecRows((p) => p.filter((_, i) => i !== idx))} style={{ border: 'none', background: '#fef2f2', color: '#dc2626', borderRadius: 8, padding: '0 10px', cursor: 'pointer' }}>×</button>
                    </div>
                  ))}
                </div>

                {/* 11. SEO Settings */}
                <div style={cardStyle}>
                  <SectionHeading num="11" icon={Globe} title="SEO Settings" subtitle="Optimize how this product appears in Google Search and Shiv Novelty NX search." />
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}>
                    <div>
                      <label style={lbl}>Meta Title</label>
                      <input value={form.seo_title} onChange={(e) => setForm({ ...form, seo_title: e.target.value })} placeholder="Leave empty to use Product Name" style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>Meta Description</label>
                      <textarea rows={2} value={form.seo_description} onChange={(e) => setForm({ ...form, seo_description: e.target.value })} placeholder="Concise summary for search engines" style={inp} />
                    </div>
                    <div>
                      <label style={lbl}>Search Tags (comma-separated)</label>
                      <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="hair clip, pearl, combo, gift" style={inp} />
                    </div>
                  </div>
                </div>

                {/* 12. Publishing Settings */}
                <div style={cardStyle}>
                  <SectionHeading num="12" icon={Settings} title="Publishing Settings" subtitle="Control storefront visibility and homepage placement." />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
                    <div style={{ minWidth: 160 }}>
                      <label style={lbl}>Status</label>
                      <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} style={inp}>
                        <option value="approved">Approved / Live</option>
                        <option value="draft">Draft</option>
                        <option value="hidden">Hidden</option>
                      </select>
                    </div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 700, cursor: 'pointer', marginTop: 14 }}>
                      <input type="checkbox" checked={form.website_visible} onChange={(e) => setForm({ ...form, website_visible: e.target.checked })} /> Visible on Storefront
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 700, cursor: 'pointer', marginTop: 14 }}>
                      <input type="checkbox" checked={form.is_featured} onChange={(e) => setForm({ ...form, is_featured: e.target.checked })} /> Featured Product
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 700, cursor: 'pointer', marginTop: 14 }}>
                      <input type="checkbox" checked={form.is_trending} onChange={(e) => setForm({ ...form, is_trending: e.target.checked })} /> Trending Now
                    </label>
                  </div>
                </div>
              </div>

              {/* Right Column: Sticky Live Preview */}
              <div style={{ position: 'sticky', top: 82, alignSelf: 'start' }}>
                <div style={{ ...cardStyle, padding: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>Live Storefront Preview</div>
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, overflow: 'hidden', background: '#fff' }}>
                    <div style={{ aspectRatio: '1/1', background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                      {previewImage ? <img src={previewImage} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <ImageIcon size={32} color="#cbd5e1" />}
                      {computedDiscount > 0 && (
                        <span style={{ position: 'absolute', top: 8, left: 8, background: '#9D174D', color: '#fff', fontSize: 10.5, fontWeight: 800, padding: '2px 8px', borderRadius: 999 }}>{computedDiscount}% OFF</span>
                      )}
                    </div>
                    <div style={{ padding: 12 }}>
                      <div style={{ fontSize: 10.5, color: '#7c3aed', fontWeight: 700 }}>{activeCategory?.name || 'Category'}</div>
                      <div style={{ fontSize: 13.5, fontWeight: 800, color: '#0f172a', margin: '3px 0 6px' }}>{form.title || 'Your Product Name'}</div>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 8 }}>
                        <span style={{ fontSize: 16, fontWeight: 900, color: '#0F2142' }}>₹{previewPrice || 0}</span>
                        {previewMrp > previewPrice && <span style={{ fontSize: 12, color: '#94a3b8', textDecoration: 'line-through' }}>₹{previewMrp}</span>}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
                        <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: '#f5f0ff', color: '#3B0B59' }}>{getSizeModeBadge(form.size_mode)}</span>
                        <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 999, background: '#ecfdf5', color: '#047857' }}>{totalVariantStock} in stock</span>
                      </div>
                      <button type="button" disabled style={{ width: '100%', padding: '8px 0', borderRadius: 8, border: 'none', background: '#0F2142', color: '#fff', fontWeight: 800, fontSize: 12 }}>Add to Cart</button>
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
                    <button type="submit" disabled={saving} style={{ width: '100%', padding: '11px 0', borderRadius: 10, border: 'none', background: '#3B0B59', color: '#fff', fontWeight: 800, fontSize: 13.5, cursor: 'pointer', opacity: saving ? 0.7 : 1 }}>
                      {saving ? 'Saving…' : editProduct ? 'Save Changes' : 'Publish Product'}
                    </button>
                    <button type="button" onClick={() => setShowForm(false)} style={{ width: '100%', padding: '9px 0', borderRadius: 10, border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
                  </div>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}

      <style>{`
        @media (max-width: 960px) {
          .snnx-admin-grid { grid-template-columns: 1fr !important; }
        }
      `}</style>
    </div>
  );
}
