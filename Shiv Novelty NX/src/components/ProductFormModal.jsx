import { useEffect, useRef, useState } from 'react';
import {
  X, UploadCloud, Plus, Trash2, Star, ImagePlus, Sparkles, Check,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { AdminService, CatalogService, TenantService } from '../services';
import { PRODUCT_TYPES } from '../configuration/tenantConfig';
import { resolveImageUrl } from '../api/client';

const EMPTY_VARIANT = () => ({
  size: 'Standard',
  color: '',
  color_hex: '#2D0A4E',
  sku: '',
  barcode: '',
  stock: 10,
  mrp: '',
  selling_price: '',
  is_available: true,
});

export default function ProductFormModal({ productId = null, categories = [], onClose, onSaved }) {
  const fileInputRef = useRef(null);
  const [loading, setLoading] = useState(!!productId);
  const [saving, setSaving] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [activeTab, setActiveTab] = useState('basic');

  const [form, setForm] = useState({
    title: '',
    description: '',
    category_id: '',
    product_type: 'individual',
    manufacturer: '',
    sku: '',
    barcode: '',
    hsn_code: '',
    gst_rate: '18',
    mrp: '',
    selling_price: '',
    purchase_price: '',
    discount_percent: '0',
    video_url: '',
    tags: '',
    seo_title: '',
    seo_description: '',
    is_featured: false,
    is_trending: false,
    website_visible: true,
    status: 'approved',
  });

  // Existing saved images (when editing) + newly picked local files + extra URLs
  const [existingImages, setExistingImages] = useState([]);
  const [newFiles, setNewFiles] = useState([]); // { file, preview }
  const [urlInput, setUrlInput] = useState('');
  const [extraUrls, setExtraUrls] = useState([]);
  const [variants, setVariants] = useState([EMPTY_VARIANT()]);
  const [specs, setSpecs] = useState([{ key: '', value: '' }]);

  useEffect(() => {
    TenantService.getAttributeTemplates().then(setTemplates).catch(() => {});
  }, []);

  useEffect(() => {
    if (!productId) return;
    setLoading(true);
    CatalogService.getProduct(productId)
      .then((p) => {
        const mrp = Number(p.mrp || p.price || 0);
        const disc = Number(p.discount_percent || 0);
        const sell = disc > 0 ? Math.round(mrp * (1 - disc / 100)) : mrp;
        setForm({
          title: p.title || '',
          description: p.description || '',
          category_id: p.category_id ? String(p.category_id) : '',
          product_type: p.product_type || 'individual',
          manufacturer: p.manufacturer || '',
          sku: p.sku || '',
          barcode: p.barcode || '',
          hsn_code: p.hsn_code || '',
          gst_rate: p.gst_rate !== null && p.gst_rate !== undefined ? String(p.gst_rate) : '18',
          mrp: mrp ? String(mrp) : '',
          selling_price: sell ? String(sell) : '',
          purchase_price: p.purchase_price ? String(p.purchase_price) : '',
          discount_percent: String(disc),
          video_url: p.video_url || '',
          tags: Array.isArray(p.tags) ? p.tags.join(', ') : '',
          seo_title: p.seo_meta?.title || '',
          seo_description: p.seo_meta?.description || '',
          is_featured: !!p.is_featured,
          is_trending: !!p.is_trending,
          website_visible: p.website_visible !== false,
          status: p.status || 'approved',
        });
        setExistingImages(p.images || []);
        if (Array.isArray(p.variants) && p.variants.length > 0) {
          setVariants(
            p.variants.map((v) => ({
              id: v.id,
              size: v.size || 'Standard',
              color: v.color || '',
              color_hex: v.color_hex || '#2D0A4E',
              sku: v.sku || '',
              barcode: v.barcode || '',
              stock: v.stock ?? 0,
              mrp: v.mrp ?? '',
              selling_price: v.selling_price ?? '',
              is_available: v.is_available !== false,
            }))
          );
        }
        const specEntries = Object.entries({ ...(p.custom_attributes || {}), ...(p.specifications || {}) });
        if (specEntries.length > 0) {
          setSpecs(specEntries.map(([key, value]) => ({ key, value: String(value) })));
        }
      })
      .catch(() => toast.error('Could not load product details'))
      .finally(() => setLoading(false));
  }, [productId]);

  // Auto-calculate discount % when MRP & selling price change
  const updatePricing = (field, val) => {
    setForm((prev) => {
      const next = { ...prev, [field]: val };
      const m = Number(field === 'mrp' ? val : prev.mrp);
      const s = Number(field === 'selling_price' ? val : prev.selling_price);
      if (m > 0 && s > 0 && m >= s) {
        next.discount_percent = (((m - s) / m) * 100).toFixed(1).replace(/\.0$/, '');
      }
      return next;
    });
  };

  const handleFilesSelected = (fileList) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    const picked = Array.from(fileList || []).filter((f) => {
      if (!allowed.includes(f.type)) {
        toast.error(`${f.name}: only JPG, PNG, WEBP allowed`);
        return false;
      }
      if (f.size > 10 * 1024 * 1024) {
        toast.error(`${f.name}: max file size is 10MB`);
        return false;
      }
      return true;
    });
    const mapped = picked.map((file) => ({ file, preview: URL.createObjectURL(file) }));
    setNewFiles((prev) => [...prev, ...mapped]);
  };

  const applyTemplate = (tpl) => {
    const keys = Array.isArray(tpl.attribute_keys) ? tpl.attribute_keys : [];
    const existingKeys = new Set(specs.map((s) => s.key.toLowerCase()));
    const toAdd = keys.filter((k) => !existingKeys.has(k.toLowerCase())).map((k) => ({ key: k, value: '' }));
    setSpecs((prev) => [...prev.filter((s) => s.key.trim() || s.value.trim()), ...toAdd]);
    toast.success(`Applied "${tpl.name}" attributes`);
  };

  const handleDeleteExistingImg = async (imgId) => {
    if (!productId) return;
    try {
      const updated = await AdminService.deleteProductImage(productId, imgId);
      setExistingImages(updated);
      toast.success('Photo removed');
    } catch {
      toast.error('Failed to delete photo');
    }
  };

  const handleSetPrimary = async (imgId) => {
    if (!productId) return;
    try {
      const updated = await AdminService.setPrimaryImage(productId, imgId);
      setExistingImages(updated);
      toast.success('Primary photo updated');
    } catch {
      toast.error('Failed to update primary photo');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return toast.error('Product title is required');
    const effMrp = Number(form.mrp || form.selling_price || 0);
    if (!effMrp) return toast.error('Please enter MRP or Selling Price');
    if (!productId && newFiles.length === 0 && extraUrls.length === 0) {
      setActiveTab('media');
      return toast.error('Please upload at least one product photo');
    }

    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('title', form.title.trim());
      fd.append('description', form.description);
      fd.append('price', String(effMrp));
      fd.append('mrp', String(effMrp));
      if (form.selling_price) fd.append('selling_price', form.selling_price);
      if (form.purchase_price) fd.append('purchase_price', form.purchase_price);
      fd.append('discount_percent', String(form.discount_percent || 0));
      if (form.category_id) fd.append('category_id', form.category_id);
      fd.append('product_type', form.product_type);
      fd.append('manufacturer', form.manufacturer);
      fd.append('sku', form.sku);
      fd.append('barcode', form.barcode);
      fd.append('hsn_code', form.hsn_code);
      if (form.gst_rate !== '') fd.append('gst_rate', form.gst_rate);
      fd.append('video_url', form.video_url);
      fd.append('is_featured', String(form.is_featured));
      fd.append('is_trending', String(form.is_trending));
      fd.append('website_visible', String(form.website_visible));
      fd.append('status', form.status);

      const tagList = form.tags.split(',').map((t) => t.trim()).filter(Boolean);
      fd.append('tags', JSON.stringify(tagList));

      const specObj = {};
      specs.forEach(({ key, value }) => {
        if (key.trim() && value.trim()) specObj[key.trim()] = value.trim();
      });
      fd.append('specifications', JSON.stringify(specObj));
      fd.append('custom_attributes', JSON.stringify(specObj));
      fd.append('seo_meta', JSON.stringify({ title: form.seo_title, description: form.seo_description }));

      const cleanVariants = variants
        .filter((v) => String(v.size || '').trim())
        .map((v) => ({
          ...(v.id ? { id: v.id } : {}),
          size: String(v.size).trim(),
          color: v.color.trim() || undefined,
          color_hex: v.color.trim() ? v.color_hex : undefined,
          sku: v.sku.trim() || undefined,
          barcode: v.barcode.trim() || undefined,
          stock: Number(v.stock || 0),
          mrp: v.mrp !== '' ? Number(v.mrp) : effMrp,
          selling_price: v.selling_price !== '' ? Number(v.selling_price) : undefined,
          is_available: v.is_available !== false,
        }));
      fd.append('variants', JSON.stringify(cleanVariants));

      if (extraUrls.length > 0) fd.append('image_urls', JSON.stringify(extraUrls));
      newFiles.forEach(({ file }) => fd.append('images', file));

      if (productId) {
        await AdminService.updateProduct(productId, fd);
        toast.success('Product updated successfully!');
      } else {
        await AdminService.createProduct(fd);
        toast.success('Product published to Shiv Novelty NX!');
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const marginPct = (() => {
    const p = Number(form.purchase_price || 0);
    const s = Number(form.selling_price || form.mrp || 0);
    if (p > 0 && s > 0) return (((s - p) / s) * 100).toFixed(1);
    return null;
  })();

  const MODAL_TABS = [
    { id: 'basic', label: 'Basic Info' },
    { id: 'media', label: `Photos (${existingImages.length + newFiles.length + extraUrls.length})` },
    { id: 'pricing', label: 'Pricing, SKU & HSN' },
    { id: 'variants', label: `Variants (${variants.length})` },
    { id: 'specs', label: 'Specs & SEO' },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white w-full max-w-4xl max-h-[94vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#2D0A4E] text-white flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold">{productId ? 'Edit Product' : 'Add New Product'}</h2>
            <p className="text-[11px] text-purple-200">Photos stored strictly in tenants/shiv-novelty-nx/products/</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer" aria-label="Close modal">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="px-4 py-2.5 bg-[#FAF8FC] border-b border-[#ECE9F0] flex gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {MODAL_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer ${
                activeTab === t.id ? 'bg-[#2D0A4E] text-white' : 'text-[#4A4356] hover:bg-[#ECE5F5]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex-1 flex items-center justify-center py-20"><div className="snnx-spinner" /></div>
        ) : (
          <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* BASIC INFO */}
              {activeTab === 'basic' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#231E2B] mb-1">Product Title *</label>
                    <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Pearl Butterfly Hair Claw Clips (Pack of 6)" className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#231E2B] mb-1">Category / Subcategory</label>
                    <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#DCD7E5] bg-white text-sm outline-none focus:border-[#2D0A4E]">
                      <option value="">Select Category</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.parent_id ? `↳ ${c.name}` : c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#231E2B] mb-1">Product Type</label>
                    <select value={form.product_type} onChange={(e) => setForm({ ...form, product_type: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#DCD7E5] bg-white text-sm outline-none focus:border-[#2D0A4E]">
                      {PRODUCT_TYPES.map((pt) => <option key={pt.value} value={pt.value}>{pt.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#231E2B] mb-1">Brand / Manufacturer</label>
                    <input value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} placeholder="e.g. Shiv Novelty NX / Lakme / Generic" className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#231E2B] mb-1">Listing Status</label>
                    <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#DCD7E5] bg-white text-sm outline-none focus:border-[#2D0A4E]">
                      <option value="approved">Live (Published)</option>
                      <option value="pending">Pending Review</option>
                      <option value="rejected">Hidden / Rejected</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#231E2B] mb-1">Full Description</label>
                    <textarea rows={4} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Describe materials, dimensions, care instructions, package contents, benefits..." className="w-full p-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
                  </div>
                  <div className="sm:col-span-2 flex flex-wrap gap-5 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input type="checkbox" checked={form.is_trending} onChange={(e) => setForm({ ...form, is_trending: e.target.checked })} className="accent-[#2D0A4E]" /> Trending Product
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input type="checkbox" checked={form.is_featured} onChange={(e) => setForm({ ...form, is_featured: e.target.checked })} className="accent-[#2D0A4E]" /> Featured Product
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input type="checkbox" checked={form.website_visible} onChange={(e) => setForm({ ...form, website_visible: e.target.checked })} className="accent-[#2D0A4E]" /> Visible on Storefront
                    </label>
                  </div>
                </div>
              )}

              {/* PHOTOS & MEDIA */}
              {activeTab === 'media' && (
                <div className="space-y-5">
                  <div
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); handleFilesSelected(e.dataTransfer.files); }}
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-[#C7B8DB] hover:border-[#2D0A4E] rounded-2xl bg-[#FAF8FC] p-8 text-center cursor-pointer transition-colors"
                  >
                    <UploadCloud className="w-10 h-10 text-[#6B21A8] mx-auto mb-2" />
                    <p className="text-sm font-bold text-[#16131A]">Click or Drag &amp; Drop Product Photos</p>
                    <p className="text-xs text-[#6B6478] mt-1">Supports multiple JPG, PNG, WEBP images (up to 10MB each). Uploaded straight to your isolated tenant cloud storage.</p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => { handleFilesSelected(e.target.files); e.target.value = ''; }}
                    />
                  </div>

                  {/* Add by URL optional */}
                  <div className="flex gap-2">
                    <input
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="Or paste an external image URL (https://...)"
                      className="flex-1 h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-xs outline-none focus:border-[#2D0A4E]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!urlInput.trim()) return;
                        setExtraUrls((prev) => [...prev, urlInput.trim()]);
                        setUrlInput('');
                      }}
                      className="px-4 h-10 rounded-xl bg-[#F3EBF9] text-[#2D0A4E] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" /> Add URL
                    </button>
                  </div>

                  {/* Photo Previews */}
                  {(existingImages.length > 0 || newFiles.length > 0 || extraUrls.length > 0) && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
                      {existingImages.map((img) => (
                        <div key={img.id} className="relative rounded-xl border border-[#ECE9F0] overflow-hidden aspect-square group">
                          <img src={resolveImageUrl(img.image_url)} alt="" className="w-full h-full object-cover" />
                          {img.is_primary && (
                            <span className="absolute top-1.5 left-1.5 bg-[#2D0A4E] text-white text-[9px] font-bold px-1.5 py-0.5 rounded">PRIMARY</span>
                          )}
                          <div className="absolute inset-x-1 bottom-1 flex justify-between gap-1">
                            {!img.is_primary && (
                              <button type="button" onClick={() => handleSetPrimary(img.id)} className="bg-white/95 text-[#2D0A4E] p-1 rounded shadow cursor-pointer" title="Set Primary">
                                <Star className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button type="button" onClick={() => handleDeleteExistingImg(img.id)} className="bg-white/95 text-rose-600 p-1 rounded shadow cursor-pointer ml-auto" title="Delete">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}

                      {newFiles.map((nf, i) => (
                        <div key={nf.preview} className="relative rounded-xl border-2 border-[#6B21A8]/40 overflow-hidden aspect-square">
                          <img src={nf.preview} alt="" className="w-full h-full object-cover" />
                          <span className="absolute top-1.5 left-1.5 bg-emerald-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">NEW</span>
                          <button type="button" onClick={() => setNewFiles((prev) => prev.filter((_, idx) => idx !== i))} className="absolute top-1.5 right-1.5 bg-white text-rose-600 p-1 rounded-full shadow cursor-pointer">
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}

                      {extraUrls.map((u, i) => (
                        <div key={u + i} className="relative rounded-xl border border-[#ECE9F0] overflow-hidden aspect-square">
                          <img src={u} alt="" className="w-full h-full object-cover" />
                          <span className="absolute top-1.5 left-1.5 bg-blue-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">URL</span>
                          <button type="button" onClick={() => setExtraUrls((prev) => prev.filter((_, idx) => idx !== i))} className="absolute top-1.5 right-1.5 bg-white text-rose-600 p-1 rounded-full shadow cursor-pointer">
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-[#231E2B] mb-1">Product Video URL (Optional)</label>
                    <input value={form.video_url} onChange={(e) => setForm({ ...form, video_url: e.target.value })} placeholder="https://..." className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-xs outline-none focus:border-[#2D0A4E]" />
                  </div>
                </div>
              )}

              {/* PRICING, SKU, HSN, GST */}
              {activeTab === 'pricing' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-[#231E2B] mb-1">MRP (₹) *</label>
                      <input type="number" step="0.01" required value={form.mrp} onChange={(e) => updatePricing('mrp', e.target.value)} placeholder="499" className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#231E2B] mb-1">Selling Price (₹)</label>
                      <input type="number" step="0.01" value={form.selling_price} onChange={(e) => updatePricing('selling_price', e.target.value)} placeholder="299" className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#231E2B] mb-1">Discount (%)</label>
                      <input type="number" step="0.1" value={form.discount_percent} onChange={(e) => setForm({ ...form, discount_percent: e.target.value })} className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#231E2B] mb-1">Purchase / Cost Price (₹)</label>
                      <input type="number" step="0.01" value={form.purchase_price} onChange={(e) => setForm({ ...form, purchase_price: e.target.value })} placeholder="120" className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
                      {marginPct && <p className="text-[11px] font-bold text-emerald-700 mt-1">Estimated Margin: {marginPct}%</p>}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#231E2B] mb-1">GST Rate (%)</label>
                      <select value={form.gst_rate} onChange={(e) => setForm({ ...form, gst_rate: e.target.value })} className="w-full h-10 px-3 rounded-xl border border-[#DCD7E5] bg-white text-sm outline-none focus:border-[#2D0A4E]">
                        {['0', '5', '12', '18', '28'].map((g) => <option key={g} value={g}>{g}% GST</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#231E2B] mb-1">HSN Code</label>
                      <input value={form.hsn_code} onChange={(e) => setForm({ ...form, hsn_code: e.target.value })} placeholder="e.g. 9615 / 7117 / 3304" className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#231E2B] mb-1">Master SKU</label>
                      <input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })} placeholder="e.g. SNNX-HC-001" className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-[#231E2B] mb-1">Barcode / EAN / UPC</label>
                      <input value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="e.g. 8901234567890" className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-sm outline-none focus:border-[#2D0A4E]" />
                    </div>
                  </div>
                </div>
              )}

              {/* VARIANTS */}
              {activeTab === 'variants' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-[#6B6478]">Flexible variants: Pack Qty, Design, Material, Volume, Model, Size, or Colour.</p>
                    <button type="button" onClick={() => setVariants((prev) => [...prev, EMPTY_VARIANT()])} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#2D0A4E] text-white text-xs font-bold cursor-pointer">
                      <Plus className="w-3.5 h-3.5" /> Add Variant
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {variants.map((v, idx) => (
                      <div key={v.id || idx} className="p-3.5 rounded-xl border border-[#ECE9F0] bg-[#FAF8FC] grid grid-cols-2 sm:grid-cols-6 gap-2.5 items-end text-xs">
                        <div className="col-span-2 sm:col-span-2">
                          <label className="block text-[10px] font-bold text-[#5B5566] mb-1">Variant / Pack / Size Label *</label>
                          <input value={v.size} onChange={(e) => setVariants((prev) => prev.map((it, i) => i === idx ? { ...it, size: e.target.value } : it))} placeholder="Pack of 6 / 50ml / Standard" className="w-full h-9 px-2.5 rounded-lg border border-[#DCD7E5] bg-white" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#5B5566] mb-1">Colour (Optional)</label>
                          <div className="flex gap-1">
                            <input type="color" value={v.color_hex || '#2D0A4E'} onChange={(e) => setVariants((prev) => prev.map((it, i) => i === idx ? { ...it, color_hex: e.target.value } : it))} className="w-8 h-9 rounded border border-[#DCD7E5] cursor-pointer p-0.5 bg-white" />
                            <input value={v.color} onChange={(e) => setVariants((prev) => prev.map((it, i) => i === idx ? { ...it, color: e.target.value } : it))} placeholder="Gold" className="w-full h-9 px-2 rounded-lg border border-[#DCD7E5] bg-white" />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#5B5566] mb-1">SKU</label>
                          <input value={v.sku} onChange={(e) => setVariants((prev) => prev.map((it, i) => i === idx ? { ...it, sku: e.target.value.toUpperCase() } : it))} placeholder="SKU-V1" className="w-full h-9 px-2 rounded-lg border border-[#DCD7E5] bg-white" />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-[#5B5566] mb-1">Stock *</label>
                          <input type="number" value={v.stock} onChange={(e) => setVariants((prev) => prev.map((it, i) => i === idx ? { ...it, stock: e.target.value } : it))} className="w-full h-9 px-2 rounded-lg border border-[#DCD7E5] bg-white" />
                        </div>
                        <div className="flex items-center gap-2 justify-end">
                          <label className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer">
                            <input type="checkbox" checked={v.is_available !== false} onChange={(e) => setVariants((prev) => prev.map((it, i) => i === idx ? { ...it, is_available: e.target.checked } : it))} className="accent-[#2D0A4E]" /> On
                          </label>
                          {variants.length > 1 && (
                            <button type="button" onClick={() => setVariants((prev) => prev.filter((_, i) => i !== idx))} className="text-rose-500 p-1.5 cursor-pointer" title="Remove">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* SPECS & SEO */}
              {activeTab === 'specs' && (
                <div className="space-y-5">
                  {templates.length > 0 && (
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#6B21A8] mb-2 inline-flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5" /> Quick Attribute Presets
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {templates.map((tpl) => (
                          <button key={tpl.id} type="button" onClick={() => applyTemplate(tpl)} className="text-[11px] font-semibold px-3 py-1 rounded-full bg-[#F3EBF9] hover:bg-[#2D0A4E] text-[#2D0A4E] hover:text-white cursor-pointer transition-colors">
                            + {tpl.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-[#231E2B]">Product Specifications &amp; Attributes</label>
                      <button type="button" onClick={() => setSpecs((prev) => [...prev, { key: '', value: '' }])} className="text-xs font-bold text-[#2D0A4E] cursor-pointer">+ Add Row</button>
                    </div>
                    {specs.map((row, idx) => (
                      <div key={idx} className="flex gap-2">
                        <input value={row.key} onChange={(e) => setSpecs((prev) => prev.map((it, i) => i === idx ? { ...it, key: e.target.value } : it))} placeholder="Attribute (e.g. Material)" className="flex-1 h-9 px-3 rounded-lg border border-[#DCD7E5] text-xs" />
                        <input value={row.value} onChange={(e) => setSpecs((prev) => prev.map((it, i) => i === idx ? { ...it, value: e.target.value } : it))} placeholder="Value (e.g. Matte Acrylic)" className="flex-1 h-9 px-3 rounded-lg border border-[#DCD7E5] text-xs" />
                        <button type="button" onClick={() => setSpecs((prev) => prev.filter((_, i) => i !== idx))} className="text-rose-500 px-1 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    ))}
                  </div>

                  <div className="border-t border-[#ECE9F0] pt-4 space-y-3">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#231E2B]">SEO &amp; Tags</h3>
                    <input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="Tags (comma separated, e.g. hair clips, korean, pearl, gift)" className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-xs" />
                    <input value={form.seo_title} onChange={(e) => setForm({ ...form, seo_title: e.target.value })} placeholder="SEO Meta Title (optional)" className="w-full h-10 px-3.5 rounded-xl border border-[#DCD7E5] text-xs" />
                    <textarea rows={2} value={form.seo_description} onChange={(e) => setForm({ ...form, seo_description: e.target.value })} placeholder="SEO Meta Description (optional)" className="w-full p-3 rounded-xl border border-[#DCD7E5] text-xs" />
                  </div>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-5 py-3.5 bg-[#FAF8FC] border-t border-[#ECE9F0] flex items-center justify-between gap-3 shrink-0">
              <button type="button" onClick={onClose} className="px-5 h-10 rounded-full border border-[#DCD7E5] text-xs font-bold text-[#3E384A] cursor-pointer">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="px-6 h-10 rounded-full bg-[#2D0A4E] hover:bg-[#3E1268] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                <Check className="w-4 h-4" />
                {saving ? 'Saving & Uploading...' : productId ? 'Save Changes' : 'Publish Product'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
