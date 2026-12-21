import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Search,
  RefreshCw,
  Upload,
  Globe,
  EyeOff,
  Archive,
  FileEdit,
  Trash2,
  X,
  Star,
  CheckCircle2,
  Shirt,
  Copy,
  Share2,
  Barcode,
  Palette,
  Check,
} from 'lucide-react';
import { api, formatINR, resolveImageUrl } from '../services/api';

const POS_COLOUR_SWATCHES = [
  { name: 'Black', hex: '#111827' },
  { name: 'White', hex: '#F9FAFB' },
  { name: 'Navy Blue', hex: '#1E3A5F' },
  { name: 'Maroon', hex: '#7F1D1D' },
  { name: 'Olive Green', hex: '#4D5D3B' },
  { name: 'Beige', hex: '#D6C7B2' },
  { name: 'Grey', hex: '#6B7280' },
  { name: 'Sky Blue', hex: '#38BDF8' },
];

const SIZE_PRESETS = {
  letter: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'],
  numerical_waist: ['28', '30', '32', '34', '36', '38', '40', '42'],
  footwear: ['6', '7', '8', '9', '10', '11'],
  custom: ['Free Size'],
};

const EMPTY_FORM = {
  title: '',
  description: '',
  category_id: '',
  brand_id: '',
  supplier_id: '',
  manufacturer: '',
  purchase_price: '',
  selling_price: '',
  mrp: '',
  gst_rate: '0',
  hsn_code: '',
  sku: '',
  barcode: '',
  gender: 'men',
  size_system: 'letter',
  fit_type: 'Regular Fit',
  primary_colour: '',
  fabric: '',
  style: '',
  occasion: '',
  tags: '',
  specifications_note: '',
  is_featured: false,
  is_trending: false,
  website_visible: true,
  store_id: '',
};

export default function ProductManagementView({ user, notify, onCatalogChanged, onOpenBarcodeStudio }) {
  const [products, setProducts] = useState([]);
  const [meta, setMeta] = useState({ categories: [], brands: [], suppliers: [], stores: [] });
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [variants, setVariants] = useState([
    { size: 'M', sku: '', barcode: '', stock: 10, extra_price: 0, cost_price: '', color: '', material: '', low_stock_threshold: 5 },
    { size: 'L', sku: '', barcode: '', stock: 10, extra_price: 0, cost_price: '', color: '', material: '', low_stock_threshold: 5 },
  ]);
  const [imageFiles, setImageFiles] = useState([]);
  const [imageColourTags, setImageColourTags] = useState([]);
  const [existingImages, setExistingImages] = useState([]);
  const [variantColourFilter, setVariantColourFilter] = useState('All');
  const [colours, setColours] = useState([]);
  const [customColourName, setCustomColourName] = useState('');
  const [customColourHex, setCustomColourHex] = useState('#111827');
  const [imageUrlsText, setImageUrlsText] = useState('');
  const [saving, setSaving] = useState(false);

  const perms = user?.permissions || [];
  const isAdmin = ['super_admin', 'admin', 'store_admin'].includes(String(user?.role || '').toLowerCase());
  const canCreate = isAdmin || perms.includes('pos.product_create') || perms.includes('erp.manage_inventory');
  const canEdit = isAdmin || perms.includes('pos.product_edit') || perms.includes('erp.manage_inventory');
  const canPublish = isAdmin || perms.includes('pos.website_publish') || perms.includes('erp.manage_inventory');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [pRes, mRes] = await Promise.all([
        api.get('/pos/enterprise/products', { params: { status: statusFilter, search: search.trim() || undefined } }),
        api.get('/pos/enterprise/meta'),
      ]);
      setProducts(pRes.data?.products || []);
      setMeta(mRes.data || { categories: [], brands: [], suppliers: [], stores: [] });
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to load central product catalogue');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [statusFilter]);

  const handleCategoryChange = (catId) => {
    const cat = (meta.categories || []).find((c) => String(c.id) === String(catId));
    const nm = `${cat?.name || ''} ${cat?.slug || ''}`.toLowerCase();
    let sys = form.size_system;
    if (/(shoe|footwear|sneaker|boot)/.test(nm)) sys = 'footwear';
    else if (/(jean|trouser|chino|cargo|pant|short|bottom)/.test(nm)) sys = 'numerical_waist';
    else if (/(cap|belt|watch|accessor)/.test(nm)) sys = 'custom';
    else sys = 'letter';

    setForm((prev) => ({ ...prev, category_id: catId, size_system: sys }));
    if (!editingProduct) {
      applySizePreset(sys);
    }
  };

  const applySizePreset = (sys) => {
    setForm((prev) => ({ ...prev, size_system: sys }));
    const preset = SIZE_PRESETS[sys] || SIZE_PRESETS.letter;
    if (colours.length > 0) {
      const existingByKey = new Map(
        variants.map((v) => [`${String(v.color || '').trim().toLowerCase()}::${String(v.size || '').trim().toUpperCase()}`, v])
      );
      const nextRows = [];
      colours.forEach((c) => {
        preset.forEach((sz) => {
          const prev = existingByKey.get(`${c.color_name.toLowerCase()}::${String(sz).toUpperCase()}`);
          nextRows.push(
            prev
              ? { ...prev, color: c.color_name, color_hex: c.color_hex, size: sz }
              : {
                  size: sz,
                  sku: '',
                  barcode: '',
                  stock: 5,
                  selling_price: '',
                  extra_price: 0,
                  cost_price: form.purchase_price || '',
                  color: c.color_name,
                  color_hex: c.color_hex,
                  material: form.fabric || '',
                  low_stock_threshold: 5,
                  is_available: true,
                }
          );
        });
      });
      setColours((prev) => prev.map((c) => ({ ...c, selected_sizes: [...preset] })));
      setVariants(nextRows);
      return;
    }
    const existingBySize = new Map(variants.map((v) => [String(v.size || '').trim().toUpperCase(), v]));
    setVariants(
      preset.map((sz) => {
        const prev = existingBySize.get(String(sz).toUpperCase());
        return prev
          ? prev
          : {
              size: sz,
              sku: form.sku ? `${form.sku.toUpperCase()}-${sz}` : '',
              barcode: '',
              stock: 5,
              selling_price: '',
              extra_price: 0,
              cost_price: form.purchase_price || '',
              color: form.primary_colour || '',
              material: form.fabric || '',
              low_stock_threshold: 5,
              is_available: true,
            };
      })
    );
  };

  const openCreateModal = () => {
    setEditingProduct(null);
    setForm(EMPTY_FORM);
    setImageFiles([]);
    setImageColourTags([]);
    setExistingImages([]);
    setVariantColourFilter('All');
    setColours([]);
    setCustomColourName('');
    setCustomColourHex('#111827');
    setImageUrlsText('');
    setVariants([
      { size: 'S', sku: '', barcode: '', stock: 5, selling_price: '', extra_price: 0, cost_price: '', color: '', color_hex: '', material: '', low_stock_threshold: 5, is_available: true },
      { size: 'M', sku: '', barcode: '', stock: 10, selling_price: '', extra_price: 0, cost_price: '', color: '', color_hex: '', material: '', low_stock_threshold: 5, is_available: true },
      { size: 'L', sku: '', barcode: '', stock: 10, selling_price: '', extra_price: 0, cost_price: '', color: '', color_hex: '', material: '', low_stock_threshold: 5, is_available: true },
      { size: 'XL', sku: '', barcode: '', stock: 8, selling_price: '', extra_price: 0, cost_price: '', color: '', color_hex: '', material: '', low_stock_threshold: 5, is_available: true },
    ]);
    setShowModal(true);
  };

  const openEditModal = (p) => {
    setEditingProduct(p);
    setForm({
      title: p.title || '',
      description: p.description || '',
      category_id: p.category_id ? String(p.category_id) : '',
      brand_id: p.brand_id ? String(p.brand_id) : '',
      supplier_id: p.supplier_id ? String(p.supplier_id) : '',
      manufacturer: p.manufacturer || '',
      purchase_price: p.purchase_price || '',
      selling_price: String(p.selling_price || p.price || ''),
      mrp: String(p.mrp || p.price || ''),
      gst_rate: String(p.gst_rate ?? 0),
      hsn_code: p.hsn_code || '',
      sku: p.product_code || '',
      barcode: p.barcode || '',
      gender: p.gender || 'men',
      size_system: p.size_system || 'letter',
      fit_type: p.fit_type || 'Regular Fit',
      primary_colour: p.primary_colour || '',
      fabric: p.fabric || '',
      style: p.style || '',
      occasion: p.occasion || '',
      tags: Array.isArray(p.tags) ? p.tags.join(', ') : '',
      specifications_note: p.specifications?.summary || '',
      is_featured: Boolean(p.is_featured),
      is_trending: Boolean(p.is_trending),
      website_visible: p.website_visible !== false,
      store_id: '',
    });
    const hydratedVariants = (p.variants || []).map((v) => ({
      id: v.id,
      size: v.size,
      sku: v.sku || '',
      barcode: v.barcode || '',
      stock: Number(v.stock || 0),
      mrp: v.raw_mrp ?? '',
      selling_price: v.raw_selling_price ?? '',
      extra_price: Number(v.extra_price || 0),
      cost_price: v.cost_price || '',
      color: v.color || '',
      color_id: v.color_id || undefined,
      color_hex: v.color_hex || '',
      material: v.material || '',
      low_stock_threshold: Number(v.low_stock_threshold ?? 5),
      is_available: v.is_available !== false,
    }));
    setVariants(hydratedVariants);
    const hydratedColours = (p.colours || []).map((c) => ({
      id: c.id,
      color_name: c.color_name,
      color_hex: c.color_hex || '#111827',
      is_default: Boolean(c.is_default),
      selected_sizes: [...new Set(
        hydratedVariants.filter((v) => (v.color || '').toLowerCase() === (c.color_name || '').toLowerCase()).map((v) => v.size)
      )],
    }));
    setColours(hydratedColours);
    setExistingImages(Array.isArray(p.images_meta) ? p.images_meta : []);
    setVariantColourFilter('All');
    setImageFiles([]);
    setImageColourTags([]);
    setImageUrlsText('');
    setShowModal(true);
  };

  const togglePosColour = (name, hex = '#111827') => {
    const clean = String(name || '').trim();
    if (!clean) return;
    const cleanLower = clean.toLowerCase();
    const idx = colours.findIndex((c) => c.color_name.toLowerCase() === cleanLower);

    if (idx >= 0) {
      setColours((prev) => prev.filter((_, i) => i !== idx));
      setImageColourTags((prev) => prev.map((cn) => (cn || '').toLowerCase() === cleanLower ? '' : cn));
      setExistingImages((prev) => prev.map((img) => (img.color_name || '').toLowerCase() === cleanLower ? { ...img, color_name: '' } : img));
      if (variantColourFilter.toLowerCase() === cleanLower) setVariantColourFilter('All');
      setVariants((prev) => {
        const filtered = prev.filter((v) => String(v.color || '').trim().toLowerCase() !== cleanLower);
        if (filtered.length > 0) return filtered;
        return prev.map((v) => ({ ...v, color: '', color_hex: '', color_id: undefined }));
      });
      return;
    }

    const baseSizes = SIZE_PRESETS[form.size_system] || SIZE_PRESETS.letter;
    const defaultSizes = variants.length ? [...new Set(variants.map((v) => v.size).filter(Boolean))] : baseSizes.slice(1, 5);
    const chosenSizes = defaultSizes.length ? defaultSizes : ['M', 'L', 'XL'];
    const isFirstColour = colours.length === 0;
    const colHex = hex || '#111827';

    setColours((prev) => [...prev, { color_name: clean, color_hex: colHex, is_default: isFirstColour, selected_sizes: chosenSizes }]);
    setVariants((prev) => {
      if (isFirstColour && prev.length > 0 && prev.every((v) => !String(v.color || '').trim())) {
        return prev.map((v) => ({ ...v, color: clean, color_hex: colHex }));
      }
      const existingKeys = new Set(prev.map((v) => `${String(v.color || '').trim().toLowerCase()}::${String(v.size || '').trim().toUpperCase()}`));
      const additions = chosenSizes
        .filter((sz) => !existingKeys.has(`${cleanLower}::${String(sz).trim().toUpperCase()}`))
        .map((sz) => ({
          size: sz,
          sku: '',
          barcode: '',
          stock: 8,
          selling_price: '',
          extra_price: 0,
          cost_price: form.purchase_price || '',
          color: clean,
          color_hex: colHex,
          material: form.fabric || '',
          low_stock_threshold: 5,
          is_available: true,
        }));
      return [...prev, ...additions];
    });
  };

  const togglePosColourSize = (colourName, sizeVal) => {
    const cleanLower = String(colourName || '').trim().toLowerCase();
    const cleanSizeUpper = String(sizeVal || '').trim().toUpperCase();
    const colObj = colours.find((c) => c.color_name.toLowerCase() === cleanLower);
    const currentlyOn = (colObj?.selected_sizes || []).some((s) => String(s).toUpperCase() === cleanSizeUpper);

    setColours((prev) =>
      prev.map((x) => {
        if (x.color_name.toLowerCase() !== cleanLower) return x;
        const nextSizes = currentlyOn
          ? (x.selected_sizes || []).filter((s) => String(s).toUpperCase() !== cleanSizeUpper)
          : [...(x.selected_sizes || []), sizeVal];
        return { ...x, selected_sizes: nextSizes };
      })
    );

    setVariants((prev) => {
      if (currentlyOn) {
        return prev.filter((v) => !(String(v.color || '').trim().toLowerCase() === cleanLower && String(v.size || '').trim().toUpperCase() === cleanSizeUpper));
      }
      const exists = prev.some((v) => String(v.color || '').trim().toLowerCase() === cleanLower && String(v.size || '').trim().toUpperCase() === cleanSizeUpper);
      if (exists) return prev;
      return [
        ...prev,
        {
          size: sizeVal,
          sku: '',
          barcode: '',
          stock: 8,
          selling_price: '',
          extra_price: 0,
          cost_price: form.purchase_price || '',
          color: colObj?.color_name || colourName,
          color_hex: colObj?.color_hex || '',
          material: form.fabric || '',
          low_stock_threshold: 5,
          is_available: true,
        },
      ];
    });
  };

  const generatePosColourMatrix = () => {
    if (!colours.length) return notify('error', 'Select at least one colour first');
    const existingByKey = new Map();
    const uncolouredBySize = new Map();
    variants.forEach((v) => {
      const ck = String(v.color || '').trim().toLowerCase();
      const sk = String(v.size || '').trim().toUpperCase();
      if (ck) existingByKey.set(`${ck}::${sk}`, v);
      else if (sk && !uncolouredBySize.has(sk)) uncolouredBySize.set(sk, v);
    });
    const nextRows = [];
    colours.forEach((c, cIdx) => {
      const szList = Array.isArray(c.selected_sizes) ? c.selected_sizes : [];
      szList.forEach((sz) => {
        const key = `${c.color_name.toLowerCase()}::${String(sz).toUpperCase()}`;
        const prev = existingByKey.get(key) || (cIdx === 0 ? uncolouredBySize.get(String(sz).toUpperCase()) : null);
        if (prev) {
          nextRows.push({ ...prev, color: c.color_name, color_hex: c.color_hex, size: sz });
        } else {
          nextRows.push({
            size: sz,
            sku: '',
            barcode: '',
            stock: 8,
            selling_price: '',
            extra_price: 0,
            cost_price: form.purchase_price || '',
            color: c.color_name,
            color_hex: c.color_hex,
            material: form.fabric || '',
            low_stock_threshold: 5,
            is_available: true,
          });
        }
      });
    });
    if (nextRows.length) {
      setVariants(nextRows);
      notify('success', `Synced ${nextRows.length} Colour × Size variant(s) (existing barcodes preserved).`);
    } else {
      notify('error', 'Select at least one size under a colour');
    }
  };

  const handleDeleteExistingImg = async (imgId) => {
    if (!editingProduct) return;
    try {
      await api.delete(`/products/${editingProduct.id}/images/${imgId}`);
      setExistingImages((prev) => prev.filter((x) => x.id !== imgId));
      notify('success', 'Image deleted');
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to delete image');
    }
  };

  const handleSetPrimaryExistingImg = async (imgId) => {
    if (!editingProduct) return;
    try {
      await api.put(`/products/${editingProduct.id}/images/${imgId}/primary`);
      setExistingImages((prev) => prev.map((x) => ({ ...x, is_primary: x.id === imgId })));
      notify('success', 'Primary image updated');
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to update primary image');
    }
  };

  const handleSubmitProduct = async (actionMode) => {
    if (!form.title.trim() || !(Number(form.selling_price || form.mrp) > 0)) {
      return notify('error', 'Enter product name and positive selling price.');
    }
    const seenPairs = new Set();
    for (const v of variants) {
      const sz = String(v.size || '').trim();
      if (!sz) continue;
      const pk = `${String(v.color || '').trim().toLowerCase()}::${sz.toUpperCase()}`;
      if (seenPairs.has(pk)) {
        return notify('error', `Duplicate variant row: ${v.color ? `${v.color} / ` : ''}${sz}. Keep each Colour × Size unique.`);
      }
      seenPairs.add(pk);
    }
    setSaving(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) {
          if (k === 'tags') {
            const arr = String(v).split(',').map((s) => s.trim()).filter(Boolean);
            fd.append('tags', JSON.stringify(arr));
          } else if (k === 'specifications_note') {
            fd.append('specifications', JSON.stringify({ summary: v }));
          } else {
            fd.append(k, v);
          }
        }
      });
      fd.append('action_mode', actionMode);
      fd.append('price', form.mrp || form.selling_price);
      fd.append('colours', JSON.stringify(colours.map((c, idx) => ({ ...c, sort_order: idx }))));
      const colourHexMap = new Map(colours.map((c) => [c.color_name.toLowerCase(), c.color_hex]));
      const cleanVariants = variants.map((v) => ({
        ...v,
        color: v.color ? String(v.color).trim() : '',
        color_hex: v.color_hex || (v.color ? colourHexMap.get(String(v.color).trim().toLowerCase()) : '') || '',
        mrp: v.mrp !== '' && v.mrp !== null && v.mrp !== undefined ? Number(v.mrp) : '',
        selling_price: v.selling_price !== '' && v.selling_price !== null && v.selling_price !== undefined ? Number(v.selling_price) : '',
        is_available: v.is_available !== false,
      }));
      fd.append('sizes', JSON.stringify(cleanVariants));
      fd.append('variants', JSON.stringify(cleanVariants));

      if (editingProduct) {
        fd.append(
          'existing_images',
          JSON.stringify(
            existingImages.map((img, idx) => ({
              id: img.id,
              color_name: img.color_name || null,
              is_primary: Boolean(img.is_primary),
              sort_order: idx,
            }))
          )
        );
      }
      if (!editingProduct && imageUrlsText.trim()) {
        const urls = imageUrlsText.split(',').map((u) => u.trim()).filter(Boolean);
        fd.append('image_urls', JSON.stringify(urls));
      }
      if (imageFiles.length > 0) {
        const imageMeta = imageFiles.map((_, idx) => {
          const cName = imageColourTags[idx] || '';
          return {
            color_name: cName || null,
            color_hex: cName ? colourHexMap.get(cName.toLowerCase()) || null : null,
            is_primary: !editingProduct && idx === 0,
            sort_order: existingImages.length + idx,
            display_order: existingImages.length + idx,
          };
        });
        fd.append('image_meta', JSON.stringify(imageMeta));
      }
      for (const f of imageFiles) {
        fd.append('images', f);
      }

      if (editingProduct) {
        fd.set('status', actionMode === 'publish' ? 'approved' : actionMode);
        if (actionMode !== 'publish') fd.set('website_visible', 'false');
        await api.put(`/pos/enterprise/products/${editingProduct.id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        notify('success', `Product "${form.title}" updated & synced across Website & POS!`);
      } else {
        await api.post('/pos/enterprise/products', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        notify('success', actionMode === 'publish' ? `Published "${form.title}" live to Website & POS!` : `Saved "${form.title}" as Draft.`);
      }

      setShowModal(false);
      loadAll();
      onCatalogChanged && onCatalogChanged();
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const handlePublishAction = async (productId, action) => {
    try {
      await api.patch(`/pos/enterprise/products/${productId}/publish`, { action });
      notify('success', `Product ${action}ed cleanly across central catalog.`);
      loadAll();
      onCatalogChanged && onCatalogChanged();
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Permission or status update failed');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="card" style={{ padding: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 800 }}>Central Product Upload, Variants & Website Publishing</h2>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Create products with images, clothing size variants, pricing & publish directly to www.shriramclothings.in
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {['all', 'approved', 'draft', 'hidden', 'archived'].map((st) => (
            <button
              key={st}
              className={statusFilter === st ? 'btn btn-navy' : 'btn btn-outline'}
              style={{ fontSize: 12, padding: '6px 11px', textTransform: 'capitalize' }}
              onClick={() => setStatusFilter(st)}
            >
              {st === 'approved' ? 'Published' : st}
            </button>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadAll();
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input
              className="input"
              style={{ width: 230, height: 34 }}
              placeholder="Search title, 6-char ID, SKU, barcode..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button className="btn btn-outline" type="submit"><Search size={14} /></button>
          </form>
          <button className="btn btn-outline" onClick={loadAll}><RefreshCw size={14} /></button>
          {canCreate && (
            <button className="btn btn-amber" onClick={openCreateModal}>
              <Plus size={15} /> Create & Upload Product
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: 14 }}>
        <div className="table-wrap">
          <table className="pos-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>SKU / Barcode</th>
                <th>Category / Brand</th>
                <th>Size System & Stock</th>
                <th>Website Status</th>
                <th style={{ textAlign: 'right' }}>Selling / MRP</th>
                <th style={{ textAlign: 'right' }}>Labels, Publishing & Edit</th>
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <img
                        src={resolveImageUrl(p.primary_image || p.images?.[0])}
                        alt=""
                        style={{ width: 42, height: 42, borderRadius: 6, objectFit: 'cover', background: '#F8FAFC' }}
                      />
                      <div>
                        <div style={{ fontWeight: 700 }}>{p.title}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          Avail: <strong>{p.total_stock}</strong> · Reserved: {p.reserved_stock || 0} · Damaged: {p.damaged_stock || 0}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td style={{ fontSize: 12 }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <code
                        onClick={() => { if (p.product_code) { navigator.clipboard?.writeText(p.product_code); notify('success', `Copied Product ID ${p.product_code}`); } }}
                        title="Click to copy 6-char Unique Product ID"
                        style={{
                          fontWeight: 800,
                          letterSpacing: '0.06em',
                          background: '#0F172A',
                          color: '#FFFFFF',
                          padding: '2px 7px',
                          borderRadius: 5,
                          cursor: p.product_code ? 'pointer' : 'default',
                        }}
                      >
                        {p.product_code || '-'}
                      </code>
                      {p.product_code && <Copy size={11} style={{ color: '#64748B', cursor: 'pointer' }} onClick={() => { navigator.clipboard?.writeText(p.product_code); notify('success', `Copied Product ID ${p.product_code}`); }} />}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 3 }}>{p.barcode || 'Per-variant'}</div>
                  </td>
                  <td style={{ fontSize: 12 }}>
                    <div>{p.category_name || 'Apparel'}</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{p.brand_name || p.manufacturer || 'Shri Ram Clothings'}</div>
                  </td>
                  <td>
                    <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', color: '#2563EB', marginBottom: 4 }}>
                      {p.size_system || 'letter'} {(p.colours || []).length > 0 ? `· ${p.colours.length} colours` : ''}
                    </div>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {(p.variants || []).map((v) => {
                        const out = v.is_available === false || Number(v.stock) <= 0;
                        return (
                          <span
                            key={v.id}
                            className={`badge ${out ? 'badge-red' : Number(v.stock) <= (v.low_stock_threshold ?? 5) ? 'badge-amber' : 'badge-green'}`}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 3, opacity: v.is_available === false ? 0.55 : 1 }}
                          >
                            {v.color && (
                              <span style={{ width: 7, height: 7, borderRadius: '50%', background: v.color_hex || '#111827', border: '1px solid rgba(0,0,0,0.2)' }} />
                            )}
                            {v.color ? `${v.color} / ` : ''}{v.size}: {v.is_available === false ? 'Off' : v.stock}
                          </span>
                        );
                      })}
                    </div>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        p.status === 'approved' && p.website_visible !== false
                          ? 'badge-green'
                          : p.status === 'draft'
                            ? 'badge-amber'
                            : 'badge-red'
                      }`}
                    >
                      {p.status === 'approved' && p.website_visible !== false ? 'LIVE ON WEBSITE' : p.status.toUpperCase()}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 800 }}>{formatINR(p.selling_price)}</div>
                    {Number(p.mrp) > Number(p.selling_price) && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', textDecoration: 'line-through' }}>{formatINR(p.mrp)}</div>
                    )}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', gap: 4 }}>
                      <button
                        className="btn btn-outline"
                        style={{ padding: '4px 8px', color: '#16A34A', borderColor: '#BBF7D0' }}
                        title="Share product link with preview photo on WhatsApp"
                        onClick={() => {
                          const code = p.product_code || p.id;
                          const url = `https://shriramclothings.in/product/${code}`;
                          const priceVal = Number(p.selling_price || p.price || 0);
                          const msg = `${p.title} (ID: ${code})\nPrice: Rs.${priceVal.toLocaleString('en-IN')}\nShop now: ${url}`;
                          window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
                        }}
                      >
                        <Share2 size={13} />
                      </button>
                      {onOpenBarcodeStudio && (
                        <button
                          className="btn btn-outline"
                          style={{ padding: '4px 8px', color: '#0F2143', borderColor: '#C7D2FE' }}
                          title="Print barcode & QR labels for this product"
                          onClick={() => onOpenBarcodeStudio(p.id)}
                        >
                          <Barcode size={13} />
                        </button>
                      )}
                      {canEdit && (
                        <button className="btn btn-outline" style={{ padding: '4px 8px' }} title="Edit Product & Upload Images" onClick={() => openEditModal(p)}>
                          <FileEdit size={13} />
                        </button>
                      )}
                      {canPublish && p.status !== 'approved' && (
                        <button className="btn btn-green" style={{ padding: '4px 8px' }} title="Publish to Website" onClick={() => handlePublishAction(p.id, 'publish')}>
                          <Globe size={13} />
                        </button>
                      )}
                      {canPublish && p.status === 'approved' && (
                        <button className="btn btn-outline" style={{ padding: '4px 8px' }} title="Temporarily Hide from Website" onClick={() => handlePublishAction(p.id, 'hide')}>
                          <EyeOff size={13} />
                        </button>
                      )}
                      {canPublish && p.status !== 'archived' && (
                        <button className="btn btn-outline" style={{ padding: '4px 8px', color: '#DC2626' }} title="Archive Product" onClick={() => handlePublishAction(p.id, 'archive')}>
                          <Archive size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
                {!loading && !products.length && (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: 24 }}>No products found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE / EDIT PRODUCT MODAL */}
      {showModal && (
        <div className="modal-backdrop" onClick={() => setShowModal(false)}>
          <div className="modal-panel" style={{ width: '92%', maxWidth: 940, padding: 22 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, borderBottom: '1px solid var(--border-color)', paddingBottom: 10 }}>
              <div>
                <h3 style={{ fontSize: 17, fontWeight: 800 }}>
                  {editingProduct ? `Edit Product — ${editingProduct.title}` : 'Create & Publish New Product to Central Catalog'}
                </h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Saves directly to central PostgreSQL & Cloudinary image storage; syncs immediately to Website & all POS Counters.
                </div>
              </div>
              <button className="btn btn-outline" style={{ padding: 6 }} onClick={() => setShowModal(false)}><X size={16} /></button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <div style={{ gridColumn: 'span 2' }}>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Product Name *</label>
                <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Men's Linen Slim Shirt" />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Category (Auto-detects size system)</label>
                <select className="select" value={form.category_id} onChange={(e) => handleCategoryChange(e.target.value)}>
                  <option value="">Select Category</option>
                  {(meta.categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>

              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Brand</label>
                <select className="select" value={form.brand_id} onChange={(e) => setForm({ ...form, brand_id: e.target.value })}>
                  <option value="">Shri Ram Clothings (Default)</option>
                  {(meta.brands || []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Supplier</label>
                <select className="select" value={form.supplier_id} onChange={(e) => setForm({ ...form, supplier_id: e.target.value })}>
                  <option value="">Select Supplier</option>
                  {(meta.suppliers || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Manufacturer</label>
                <input className="input" value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} placeholder="Mill / Manufacturer" />
              </div>

              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Purchase Cost (₹)</label>
                <input type="number" className="input" value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: e.target.value })} />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Selling Price (₹) *</label>
                <input type="number" className="input" value={form.selling_price} onChange={(e) => setForm({ ...form, selling_price: e.target.value })} />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>MRP (₹)</label>
                <input type="number" className="input" value={form.mrp} onChange={(e) => setForm({ ...form, mrp: e.target.value })} />
              </div>

              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>GST Rate (%) / HSN Code</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input type="number" className="input" style={{ width: 80 }} value={form.gst_rate} onChange={(e) => setForm({ ...form, gst_rate: e.target.value })} />
                  <input className="input" placeholder="HSN (e.g. 6205)" value={form.hsn_code} onChange={(e) => setForm({ ...form, hsn_code: e.target.value })} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Master SKU & Barcode</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input className="input" placeholder="SKU Code" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
                  <input className="input" placeholder="Barcode" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Primary Color / Fabric</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input className="input" placeholder="Color" value={form.primary_colour} onChange={(e) => setForm({ ...form, primary_colour: e.target.value })} />
                  <input className="input" placeholder="Fabric" value={form.fabric} onChange={(e) => setForm({ ...form, fabric: e.target.value })} />
                </div>
              </div>

              <div style={{ gridColumn: 'span 2' }}>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Description & Specifications</label>
                <textarea className="input" style={{ minHeight: 54 }} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Product details, weave, care instructions..." />
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 600 }}>Tags & Store Allocation</label>
                <input className="input" placeholder="Tags (linen, formal, men)" value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} style={{ marginBottom: 6 }} />
                <select className="select" value={form.store_id} onChange={(e) => setForm({ ...form, store_id: e.target.value })}>
                  <option value="">All Stores (Central Pool)</option>
                  {(meta.stores || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>

            {/* Colour Variants & Per-Colour Image Tagging */}
            <div style={{ marginTop: 12, padding: 12, background: '#fff', borderRadius: 8, border: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <strong style={{ fontSize: 13 }}><Palette size={14} style={{ marginRight: 5, verticalAlign: 'middle' }} /> Product Colours & Per-Colour Sizes</strong>
                {colours.length > 0 && (
                  <button type="button" className="btn btn-navy" style={{ padding: '4px 10px', fontSize: 11.5 }} onClick={generatePosColourMatrix}>
                    Generate Colour × Size Matrix
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                {POS_COLOUR_SWATCHES.map((sw) => {
                  const active = colours.some((c) => c.color_name.toLowerCase() === sw.name.toLowerCase());
                  return (
                    <button
                      key={sw.name}
                      type="button"
                      onClick={() => togglePosColour(sw.name, sw.hex)}
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5,
                        padding: '4px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, cursor: 'pointer',
                        border: active ? '1.5px solid #0F172A' : '1px solid var(--border-color)',
                        background: active ? '#0F172A' : '#fff',
                        color: active ? '#fff' : 'var(--text-primary)',
                      }}
                    >
                      <span style={{ width: 10, height: 10, borderRadius: '50%', background: sw.hex, border: '1px solid rgba(0,0,0,0.2)' }} />
                      {sw.name}
                      {active && <Check size={11} />}
                    </button>
                  );
                })}
                <input type="color" value={customColourHex} onChange={(e) => setCustomColourHex(e.target.value)} style={{ width: 30, height: 28, padding: 1, borderRadius: 6, border: '1px solid var(--border-color)' }} />
                <input className="input" style={{ width: 150, height: 28, fontSize: 11.5 }} placeholder="Custom colour..." value={customColourName} onChange={(e) => setCustomColourName(e.target.value)} />
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: '3px 9px', fontSize: 11.5 }}
                  onClick={() => { if (customColourName.trim()) { togglePosColour(customColourName.trim(), customColourHex); setCustomColourName(''); } }}
                >
                  + Add
                </button>
              </div>
              {colours.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {colours.map((c) => {
                    const basePool = SIZE_PRESETS[form.size_system] || SIZE_PRESETS.letter;
                    const pool = [...new Set([...basePool, ...(c.selected_sizes || [])])];
                    return (
                      <div key={c.color_name} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', padding: '5px 8px', background: 'var(--bg-subtle)', borderRadius: 6, fontSize: 11.5 }}>
                        <span style={{ width: 11, height: 11, borderRadius: '50%', background: c.color_hex, border: '1px solid rgba(0,0,0,0.2)' }} />
                        <strong style={{ minWidth: 72 }}>{c.color_name}:</strong>
                        {pool.map((sz) => {
                          const on = (c.selected_sizes || []).includes(sz);
                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => togglePosColourSize(c.color_name, sz)}
                              style={{
                                padding: '2px 7px', borderRadius: 4, fontSize: 11, fontWeight: 700, cursor: 'pointer',
                                border: on ? '1px solid #0F172A' : '1px solid var(--border-color)',
                                background: on ? '#0F172A' : '#fff',
                                color: on ? '#fff' : 'var(--text-muted)',
                              }}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Multiple Image Upload */}
            <div style={{ marginTop: 12, padding: 12, background: 'var(--bg-subtle)', borderRadius: 8, border: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: 13 }}><Upload size={14} style={{ marginRight: 5, verticalAlign: 'middle' }} /> Product Photos & Per-Colour Tagging (Max 25)</strong>
                <label className="btn btn-blue" style={{ padding: '5px 11px', fontSize: 12 }}>
                  Choose Images
                  <input
                    type="file"
                    multiple
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const picked = Array.from(e.target.files || []);
                      setImageFiles((prev) => [...prev, ...picked]);
                      setImageColourTags((prev) => [...prev, ...picked.map(() => colours[0]?.color_name || '')]);
                    }}
                  />
                </label>
              </div>
              {editingProduct && existingImages.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(105px, 1fr))', gap: 8, marginBottom: 10 }}>
                  {existingImages.map((img, i) => (
                    <div key={img.id || i} style={{ background: '#fff', border: img.is_primary ? '2px solid #F59E0B' : '1px solid var(--border-color)', borderRadius: 8, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                      <div style={{ position: 'relative', height: 82 }}>
                        <img src={resolveImageUrl(img.image_url)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <div style={{ position: 'absolute', top: 3, right: 3, display: 'flex', gap: 2 }}>
                          {!img.is_primary && (
                            <button type="button" onClick={() => handleSetPrimaryExistingImg(img.id)} title="Set Primary" style={{ width: 20, height: 20, borderRadius: 4, border: 'none', background: 'rgba(255,255,255,0.9)', cursor: 'pointer', color: '#D97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <Star size={11} />
                            </button>
                          )}
                          <button type="button" onClick={() => handleDeleteExistingImg(img.id)} title="Delete Photo" style={{ width: 20, height: 20, borderRadius: 4, border: 'none', background: 'rgba(255,255,255,0.9)', cursor: 'pointer', color: '#DC2626', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <X size={11} />
                          </button>
                        </div>
                      </div>
                      {colours.length > 0 && (
                        <select
                          className="select"
                          style={{ height: 24, padding: '1px 4px', fontSize: 10.5, border: 'none', borderTop: '1px solid var(--border-color)', borderRadius: 0 }}
                          value={img.color_name || ''}
                          onChange={(e) => setExistingImages((prev) => prev.map((x, idx) => idx === i ? { ...x, color_name: e.target.value } : x))}
                        >
                          <option value="">All / Shared</option>
                          {colours.map((c) => <option key={c.color_name} value={c.color_name}>{c.color_name}</option>)}
                        </select>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {imageFiles.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8 }}>
                  {imageFiles.map((f, idx) => (
                    <div key={`${f.name}-${idx}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 12, background: '#fff', padding: '4px 8px', borderRadius: 6, border: '1px solid var(--border-color)' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 }}>{f.name}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        {colours.length > 0 && (
                          <select
                            className="select"
                            style={{ height: 24, padding: '1px 6px', fontSize: 11 }}
                            value={imageColourTags[idx] || ''}
                            onChange={(e) => setImageColourTags((prev) => prev.map((t, i) => (i === idx ? e.target.value : t)))}
                          >
                            <option value="">All / Shared</option>
                            {colours.map((c) => <option key={c.color_name} value={c.color_name}>{c.color_name}</option>)}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setImageFiles((prev) => prev.filter((_, i) => i !== idx));
                            setImageColourTags((prev) => prev.filter((_, i) => i !== idx));
                          }}
                          style={{ background: 'none', border: 'none', color: '#DC2626', cursor: 'pointer' }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <input
                className="input"
                style={{ fontSize: 12 }}
                placeholder="Or paste hosted HTTPS image URLs separated by commas (optional fallback)"
                value={imageUrlsText}
                onChange={(e) => setImageUrlsText(e.target.value)}
              />
            </div>

            {/* Clothing Size & Variant Matrix */}
            <div style={{ marginTop: 12, padding: 12, borderRadius: 8, border: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
                <strong style={{ fontSize: 13 }}><Shirt size={14} style={{ marginRight: 5, verticalAlign: 'middle' }} /> Size System & Per-Variant SKU / Barcode / Stock</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  {[
                    ['letter', 'Upper Wear (XS–XXXL)'],
                    ['numerical_waist', 'Bottom Wear (28–42)'],
                    ['footwear', 'Footwear (6–11)'],
                    ['custom', 'Custom / Free'],
                  ].map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={form.size_system === k ? 'btn btn-navy' : 'btn btn-outline'}
                      style={{ padding: '4px 9px', fontSize: 11 }}
                      onClick={() => applySizePreset(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ padding: '4px 9px', fontSize: 11 }}
                    onClick={() =>
                      setVariants((prev) => [...prev, { size: 'Custom', sku: '', barcode: '', stock: 0, extra_price: 0, cost_price: '', color: variantColourFilter !== 'All' ? variantColourFilter : (colours[0]?.color_name || ''), color_hex: '', material: '', low_stock_threshold: 5, is_available: true }])
                    }
                  >
                    + Row
                  </button>
                </div>
              </div>

              {variants.length > 0 && (() => {
                const byCol = new Map();
                const bySize = new Map();
                for (const v of variants) {
                  const stk = v.is_available !== false ? Math.max(0, Number(v.stock || 0)) : 0;
                  const cn = (v.color || '').trim() || 'Default';
                  if (!byCol.has(cn)) byCol.set(cn, { total: 0, hex: v.color_hex || '#111827' });
                  byCol.get(cn).total += stk;
                  const sz = String(v.size || '').trim();
                  if (!bySize.has(sz)) bySize.set(sz, { total: 0, inCol: 0, totalCol: 0 });
                  const sg = bySize.get(sz);
                  sg.total += stk;
                  sg.totalCol += 1;
                  if (stk > 0) sg.inCol += 1;
                }
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 8, padding: '6px 8px', background: 'var(--bg-subtle)', borderRadius: 6, fontSize: 11 }}>
                    {colours.length > 0 && (
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                        <strong>Filter Colour:</strong>
                        <button type="button" className={variantColourFilter === 'All' ? 'btn btn-navy' : 'btn btn-outline'} style={{ padding: '2px 7px', fontSize: 10.5 }} onClick={() => setVariantColourFilter('All')}>All ({variants.length})</button>
                        {Array.from(byCol.entries()).map(([cn, info]) => (
                          <button key={cn} type="button" className={variantColourFilter === cn ? 'btn btn-navy' : 'btn btn-outline'} style={{ padding: '2px 7px', fontSize: 10.5, display: 'inline-flex', alignItems: 'center', gap: 4 }} onClick={() => setVariantColourFilter(variantColourFilter === cn ? 'All' : cn)}>
                            <span style={{ width: 7, height: 7, borderRadius: '50%', background: info.hex }} />
                            {cn}: {info.total}
                          </button>
                        ))}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                      <strong>By Size:</strong>
                      {Array.from(bySize.entries()).map(([sz, info]) => (
                        <span key={sz} className={`badge ${info.total <= 0 ? 'badge-red' : info.inCol < info.totalCol ? 'badge-amber' : 'badge-green'}`}>
                          {sz}: {info.total <= 0 ? 'Out (0)' : colours.length > 0 ? `${info.inCol}/${info.totalCol} cols (${info.total})` : `${info.total}`}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}

              <table className="pos-table">
                <thead>
                  <tr>
                    <th>Size</th>
                    <th>SKU</th>
                    <th>Barcode</th>
                    <th>Colour / Material</th>
                    <th>Price ₹</th>
                    <th>Stock</th>
                    <th>Alert Limit</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {variants.map((v, i) => {
                    if (variantColourFilter !== 'All' && (v.color || '') !== variantColourFilter) return null;
                    const outOfStock = Number(v.stock || 0) <= 0 || v.is_available === false;
                    return (
                    <tr key={v.id || i} style={{ opacity: v.is_available === false ? 0.58 : 1 }}>
                      <td><input className="input" style={{ width: 70, padding: '4px 6px' }} value={v.size} onChange={(e) => { const n = [...variants]; n[i].size = e.target.value; setVariants(n); }} /></td>
                      <td><input className="input" style={{ padding: '4px 6px' }} placeholder="Auto SKU" value={v.sku} onChange={(e) => { const n = [...variants]; n[i].sku = e.target.value; setVariants(n); }} /></td>
                      <td><input className="input" style={{ padding: '4px 6px' }} placeholder="Auto EAN13" value={v.barcode} onChange={(e) => { const n = [...variants]; n[i].barcode = e.target.value; setVariants(n); }} /></td>
                      <td>
                        <div style={{ display: 'flex', gap: 4 }}>
                          {colours.length > 0 ? (
                            <select
                              className="select"
                              style={{ width: 92, padding: '3px 5px', fontSize: 11.5 }}
                              value={v.color || ''}
                              onChange={(e) => {
                                const cName = e.target.value;
                                const matched = colours.find((c) => c.color_name === cName);
                                const n = [...variants];
                                n[i] = { ...n[i], color: cName, color_hex: matched?.color_hex || '' };
                                setVariants(n);
                              }}
                            >
                              <option value="">Default</option>
                              {colours.map((c) => <option key={c.color_name} value={c.color_name}>{c.color_name}</option>)}
                            </select>
                          ) : (
                            <input className="input" style={{ width: 84, padding: '4px 6px' }} placeholder="Colour" value={v.color} onChange={(e) => { const n = [...variants]; n[i].color = e.target.value; setVariants(n); }} />
                          )}
                          <input className="input" style={{ width: 70, padding: '4px 6px' }} placeholder="Material" value={v.material} onChange={(e) => { const n = [...variants]; n[i].material = e.target.value; setVariants(n); }} />
                        </div>
                      </td>
                      <td><input type="number" min="0" className="input" style={{ width: 70, padding: '4px 6px' }} placeholder="Base" value={v.selling_price ?? ''} onChange={(e) => { const n = [...variants]; n[i].selling_price = e.target.value; setVariants(n); }} /></td>
                      <td><input type="number" min="0" className="input" style={{ width: 60, padding: '4px 6px' }} value={v.stock} onChange={(e) => { const n = [...variants]; n[i].stock = Number(e.target.value); setVariants(n); }} /></td>
                      <td><input type="number" min="0" className="input" style={{ width: 58, padding: '4px 6px' }} value={v.low_stock_threshold} onChange={(e) => { const n = [...variants]; n[i].low_stock_threshold = Number(e.target.value); setVariants(n); }} /></td>
                      <td>
                        <button
                          type="button"
                          onClick={() => {
                            const n = [...variants];
                            n[i] = { ...n[i], is_available: !(n[i].is_available !== false) };
                            setVariants(n);
                          }}
                          className={`badge ${outOfStock ? 'badge-red' : 'badge-green'}`}
                          style={{ border: 'none', cursor: 'pointer' }}
                        >
                          {v.is_available === false ? 'Disabled' : Number(v.stock) <= 0 ? 'Out' : 'Active'}
                        </button>
                      </td>
                      <td>
                        <button type="button" onClick={() => setVariants((prev) => prev.filter((_, idx) => idx !== i))} style={{ background: 'none', border: 'none', color: '#DC2626', cursor: 'pointer' }}>
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
              </table>
            </div>

            {/* Footer Controls */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', gap: 14, fontSize: 12.5 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={form.is_featured} onChange={(e) => setForm({ ...form, is_featured: e.target.checked })} />
                  Featured on Website
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input type="checkbox" checked={form.website_visible} onChange={(e) => setForm({ ...form, website_visible: e.target.checked })} />
                  Show on Storefront
                </label>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" disabled={saving} className="btn btn-outline" onClick={() => handleSubmitProduct('draft')}>
                  Save as Draft
                </button>
                <button type="button" disabled={saving || !canPublish} className="btn btn-amber" onClick={() => handleSubmitProduct('publish')}>
                  <Globe size={15} /> {saving ? 'Syncing...' : editingProduct ? 'Save & Publish Updates' : 'Publish on Website & POS'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
