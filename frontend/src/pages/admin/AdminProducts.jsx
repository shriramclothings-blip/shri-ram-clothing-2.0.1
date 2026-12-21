import { useState, useEffect, useCallback, Fragment } from 'react';
import { Search, Trash2, Plus, X, Upload, Pencil, Star as StarIcon, CheckSquare, Square, Zap, Filter, TrendingUp, Award, Eye, EyeOff, Ruler, Copy, History, Sparkles, Share2, ExternalLink, Palette, Check, AlertTriangle, RefreshCw } from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import { useSiteSettings } from '../../context/SiteSettingsContext';

const LETTER_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL'];
const NUMERICAL_WAIST_SIZES = ['26', '28', '30', '32', '34', '36', '38', '40', '42', '44', '46'];
const CUSTOM_SIZES = ['Free Size', 'One Size', 'Custom Waist', 'Custom Length'];
const FIT_TYPES = ['Regular Fit', 'Slim Fit', 'Relaxed Fit', 'Oversized Fit', 'Tailored Fit'];
const DEFAULT_COLOUR_SWATCHES = [
  { name: 'Black', hex: '#111827' },
  { name: 'White', hex: '#F9FAFB' },
  { name: 'Navy Blue', hex: '#1E3A5F' },
  { name: 'Maroon', hex: '#7F1D1D' },
  { name: 'Olive Green', hex: '#4D5D3B' },
  { name: 'Beige', hex: '#D6C7B2' },
  { name: 'Grey', hex: '#6B7280' },
  { name: 'Sky Blue', hex: '#38BDF8' },
  { name: 'Charcoal', hex: '#374151' },
  { name: 'Brown', hex: '#78350F' },
];
const MAX_IMAGES = 30;
const MAX_SIZE_MB = 5;
const blank = {
  title: '', description: '', price: '', discount_percent: '', category_id: '', gender: 'men',
  size_system: 'letter', size_template_id: '', size_guide_id: '', fit_type: 'Regular Fit',
};
const defaultVariant = (size = 'M', stock = 10, colorName = '', colorHex = '') => ({
  size,
  color: colorName || '',
  color_hex: colorHex || '',
  stock,
  sku: '',
  barcode: '',
  mrp: '',
  selling_price: '',
  extra_price: 0,
  weight_grams: '',
  is_available: true,
  measurements: {},
});
const inp = { width: '100%', padding: '9px 12px', fontSize: 13, border: '1.5px solid #e5e7eb', borderRadius: 8, outline: 'none', fontFamily: 'inherit', color: '#111827', background: '#fff' };

// Compute which homepage sections a product currently appears in
function getProductSections(p) {
  const sections = [];
  if (p.is_featured)                                          sections.push({ label: 'Signature',        color: '#fef9c3', text: '#854d0e' });
  if (p.is_trending && p.gender !== 'women')                 sections.push({ label: 'Trending Men',     color: '#fee2e2', text: '#991b1b' });
  if (p.is_trending && (p.gender === 'women' || p.gender === 'unisex')) sections.push({ label: 'Trending Women', color: '#fce7f3', text: '#be185d' });
  if (p.gender !== 'women')                                  sections.push({ label: 'New Arrivals',     color: '#f0fdf4', text: '#166534' });
  if (p.gender === 'women')                                  sections.push({ label: "Women's New",      color: '#fdf4ff', text: '#7e22ce' });
  if (p.category_slug === 'kurtis' && p.gender === 'women') sections.push({ label: 'Ethnic Women',     color: '#fff7ed', text: '#c2410c' });
  if (p.category_slug === 'dresses' && p.gender === 'women')sections.push({ label: 'Western Women',    color: '#eff6ff', text: '#1d4ed8' });
  return sections;
}

export default function AdminProducts() {
  const { segments } = useSiteSettings();
  const [products, setProducts] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [genderFilter, setGenderFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editProduct, setEditProduct] = useState(null);
  const [form, setForm] = useState(blank);
  const [images, setImages] = useState([]); // File objects for new upload
  const [previews, setPreviews] = useState([]); // Preview URLs for new images
  const [newImageColours, setNewImageColours] = useState([]); // color_name per uploaded file
  const [existingImages, setExistingImages] = useState([]); // Existing images from DB (when editing)
  const [primaryIdx, setPrimaryIdx] = useState(0); // Which image is primary (0-based)
  const [colours, setColours] = useState([]); // [{ id?, color_name, color_hex, is_default, selected_sizes: [] }]
  const [colourPalette, setColourPalette] = useState(DEFAULT_COLOUR_SWATCHES);
  const [customColourName, setCustomColourName] = useState('');
  const [customColourHex, setCustomColourHex] = useState('#111827');
  const [activeImageColour, setActiveImageColour] = useState('All');
  const [variantColourFilter, setVariantColourFilter] = useState('All');
  const [bulkStock, setBulkStock] = useState('');
  const [bulkSellingPrice, setBulkSellingPrice] = useState('');
  const [barcodeConflicts, setBarcodeConflicts] = useState([]);
  const [checkingBarcodes, setCheckingBarcodes] = useState(false);
  const [sizes, setSizes] = useState([defaultVariant('M', 10)]);
  const [sizeTemplates, setSizeTemplates] = useState([]);
  const [sizeGuides, setSizeGuides] = useState([]);
  const [sizeSystemOverridden, setSizeSystemOverridden] = useState(false);
  const [detectedHint, setDetectedHint] = useState(null);
  const [customNewSize, setCustomNewSize] = useState('');
  const [expandedMeasureIdx, setExpandedMeasureIdx] = useState(null);
  const [showInventoryHistory, setShowInventoryHistory] = useState(false);
  const [inventoryHistory, setInventoryHistory] = useState([]);
  const [categories, setCategories] = useState([]);
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [selected, setSelected] = useState(new Set()); // selected product IDs for bulk actions
  const [statusFilter, setStatusFilter] = useState('');
  const [flagFilter, setFlagFilter] = useState(''); // 'featured' | 'trending' | ''
  const [bulkLoading, setBulkLoading] = useState(false);
  const LIMIT = 15;

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setSelected(new Set());
    try {
      const p = new URLSearchParams({ page, limit: LIMIT });
      if (search)       p.set('search', search);
      if (genderFilter) p.set('gender', genderFilter);
      if (statusFilter) p.set('status', statusFilter);
      if (flagFilter === 'featured') p.set('featured', 'true');
      if (flagFilter === 'trending') p.set('trending', 'true');
      const res = await api.get(`/admin/products?${p}`);
      setProducts(res.data.products || []);
      setTotal(res.data.total || 0);
    } catch { toast.error('Failed to load products'); }
    finally { setLoading(false); }
  }, [page, search, genderFilter, statusFilter, flagFilter]);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);
  useEffect(() => { setPage(1); }, [search, genderFilter, statusFilter, flagFilter]);
  useEffect(() => {
    api.get('/products/categories').then(r => setCategories(r.data)).catch(() => {});
    api.get('/sizes/admin/templates').then(r => setSizeTemplates(r.data || [])).catch(() => {});
    api.get('/sizes/admin/guides').then(r => setSizeGuides(r.data || [])).catch(() => {});
    api.get('/sizes/colours').then(r => { if (Array.isArray(r.data) && r.data.length) setColourPalette(r.data); }).catch(() => {});
  }, []);

  const toggleSelect = (id) => {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selected.size === products.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(products.map(p => p.id)));
    }
  };

  // Bulk action: apply a field value to all selected products
  const bulkAction = async (field, value, label) => {
    if (!selected.size) return toast.error('Select at least one product');
    if (!confirm(`Apply "${label}" to ${selected.size} selected product(s)?`)) return;
    setBulkLoading(true);
    try {
      await Promise.all([...selected].map(id => api.put(`/admin/products/${id}`, { [field]: value })));
      toast.success(`${label} applied to ${selected.size} product(s)`);
      fetchProducts();
    } catch { toast.error('Bulk action failed'); }
    finally { setBulkLoading(false); }
  };

  const bulkDelete = async () => {
    if (!selected.size) return toast.error('Select at least one product');
    if (!confirm(`Permanently delete ${selected.size} selected product(s)? This cannot be undone.`)) return;
    setBulkLoading(true);
    try {
      await Promise.all([...selected].map(id => api.delete(`/admin/products/${id}`)));
      toast.success(`${selected.size} product(s) deleted`);
      fetchProducts();
    } catch { toast.error('Bulk delete failed'); }
    finally { setBulkLoading(false); }
  };
  const presetSizesForSystem = (sys) => {
    if (sys === 'numerical_waist') return NUMERICAL_WAIST_SIZES;
    if (sys === 'custom') return CUSTOM_SIZES;
    return LETTER_SIZES;
  };

  const runAutoDetect = async (catId, titleText, force = false) => {
    if (!force && (editProduct || sizeSystemOverridden)) return;
    if (!catId && !titleText) return;
    try {
      const res = await api.get('/sizes/detect', { params: { category_id: catId || undefined, title: titleText || undefined } });
      const { detected, suggested_template, suggested_guide } = res.data || {};
      if (!detected) return;
      setDetectedHint(detected);
      setForm(prev => ({
        ...prev,
        size_system: detected.size_system,
        size_template_id: suggested_template?.id ? String(suggested_template.id) : '',
        size_guide_id: suggested_guide?.id ? String(suggested_guide.id) : '',
      }));
      const suggestedList = (suggested_template?.sizes?.length ? suggested_template.sizes : detected.suggested_sizes) || [];
      if (suggestedList.length) {
        setSizes(prev => {
          const existingMap = new Map(prev.map(s => [String(s.size).toUpperCase(), s]));
          return suggestedList.map(sz => existingMap.get(String(sz).toUpperCase()) || defaultVariant(sz, 10));
        });
      }
    } catch { /* silent */ }
  };

  const openAdd = () => {
    setEditProduct(null);
    setForm(blank);
    setSizeSystemOverridden(false);
    setDetectedHint(null);
    setExpandedMeasureIdx(null);
    setShowInventoryHistory(false);
    setInventoryHistory([]);
    setImages([]); setPreviews([]); setNewImageColours([]); setExistingImages([]); setPrimaryIdx(0);
    setColours([]); setCustomColourName(''); setCustomColourHex('#111827');
    setActiveImageColour('All'); setVariantColourFilter('All');
    setBarcodeConflicts([]); setBulkStock(''); setBulkSellingPrice('');
    setSizes(['S', 'M', 'L', 'XL', 'XXL'].map(s => defaultVariant(s, 10)));
    setShowForm(true);
  };

  const openEdit = async (product) => {
    setEditProduct(product);
    setSizeSystemOverridden(true);
    setDetectedHint(null);
    setExpandedMeasureIdx(null);
    setShowInventoryHistory(false);
    setInventoryHistory([]);
    setForm({
      title: product.title,
      description: product.description || '',
      price: product.price,
      discount_percent: product.discount_percent || '',
      category_id: product.category_id || '',
      gender: product.gender || 'men',
      size_system: product.size_system || 'letter',
      size_template_id: product.size_template_id ? String(product.size_template_id) : '',
      size_guide_id: product.size_guide_id ? String(product.size_guide_id) : '',
      fit_type: product.fit_type || 'Regular Fit',
    });
    setImages([]); setPreviews([]); setNewImageColours([]);
    setActiveImageColour('All'); setVariantColourFilter('All'); setBarcodeConflicts([]);
    try {
      const res = await api.get(`/products/${product.id}`);
      setExistingImages(res.data.images || []);
      const primaryIndex = (res.data.images || []).findIndex(img => img.is_primary);
      setPrimaryIdx(primaryIndex >= 0 ? primaryIndex : 0);
      const variants = res.data.variants || [];
      const rawColours = res.data.colours || [];
      const hydratedColours = rawColours.map(c => {
        const matchingSizes = variants
          .filter(v => (v.color || '').toLowerCase() === (c.color_name || '').toLowerCase())
          .map(v => v.size);
        return {
          id: c.id,
          color_name: c.color_name,
          color_hex: c.color_hex || '#111827',
          color_family: c.color_family || '',
          color_temp: c.color_temp || '',
          is_default: Boolean(c.is_default),
          selected_sizes: [...new Set(matchingSizes)],
        };
      });
      setColours(hydratedColours);
      setForm(prev => ({
        ...prev,
        size_system: res.data.size_system || prev.size_system || 'letter',
        size_template_id: res.data.size_template_id ? String(res.data.size_template_id) : '',
        size_guide_id: res.data.size_guide_id ? String(res.data.size_guide_id) : '',
        fit_type: res.data.fit_type || 'Regular Fit',
      }));
      setSizes(variants.length
        ? variants.map(v => ({
            id: v.id,
            size: v.size,
            color: v.color || '',
            color_id: v.color_id || undefined,
            color_hex: v.color_hex || '',
            stock: v.stock ?? 0,
            sku: v.sku || '',
            barcode: v.barcode || '',
            mrp: v.raw_mrp ?? '',
            selling_price: v.raw_selling_price ?? '',
            extra_price: v.extra_price ?? 0,
            weight_grams: v.weight_grams ?? '',
            is_available: v.is_available !== false,
            measurements: v.measurements || {},
          }))
        : [defaultVariant('M', 10)]
      );
    } catch { setColours([]); setSizes([defaultVariant('M', 10)]); setExistingImages([]); }
    setShowForm(true);
  };

  const handleFiles = (files, explicitColour = null) => {
    const totalImages = (existingImages.length || 0) + images.length + files.length;
    if (totalImages > MAX_IMAGES) {
      toast.error(`Maximum ${MAX_IMAGES} images allowed. You can add ${MAX_IMAGES - (existingImages.length + images.length)} more.`);
      return;
    }
    const validFiles = [];
    for (const f of files) {
      if (f.size > MAX_SIZE_MB * 1024 * 1024) {
        toast.error(`${f.name} exceeds ${MAX_SIZE_MB}MB limit`);
        continue;
      }
      if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(f.type)) {
        toast.error(`${f.name} is not a valid image format`);
        continue;
      }
      validFiles.push(f);
    }
    const targetColour = explicitColour !== null
      ? explicitColour
      : (activeImageColour && activeImageColour !== 'All' && activeImageColour !== '__unassigned__' ? activeImageColour : '');
    setImages(prev => [...prev, ...validFiles]);
    setPreviews(prev => [...prev, ...validFiles.map(f => URL.createObjectURL(f))]);
    setNewImageColours(prev => [...prev, ...validFiles.map(() => targetColour)]);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    handleFiles(files);
  };

  const handleFileInput = (e) => {
    const files = Array.from(e.target.files);
    handleFiles(files);
  };

  const removeNewImage = (idx) => {
    setImages(prev => prev.filter((_, i) => i !== idx));
    setPreviews(prev => prev.filter((_, i) => i !== idx));
    setNewImageColours(prev => prev.filter((_, i) => i !== idx));
  };

  // Colour & Colour×Size Matrix Helpers (live bidirectional sync)
  const addOrToggleColour = (name, hex = '#111827', extra = {}) => {
    const clean = String(name || '').trim();
    if (!clean) return;
    const cleanLower = clean.toLowerCase();
    const existsIdx = colours.findIndex(c => c.color_name.toLowerCase() === cleanLower);

    if (existsIdx >= 0) {
      // Remove colour & its variants cleanly; preserve uncoloured base row if it was the last colour
      const remainingColours = colours.filter((_, idx) => idx !== existsIdx);
      setColours(remainingColours);
      setNewImageColours(prev => prev.map(cn => (cn || '').toLowerCase() === cleanLower ? '' : cn));
      setExistingImages(prev => prev.map(img => (img.color_name || '').toLowerCase() === cleanLower ? { ...img, color_name: '', color_hex: '' } : img));
      if (variantColourFilter.toLowerCase() === cleanLower) setVariantColourFilter('All');
      if (activeImageColour.toLowerCase() === cleanLower) setActiveImageColour('All');
      setSizes(prev => {
        const filtered = prev.filter(s => String(s.color || '').trim().toLowerCase() !== cleanLower);
        if (filtered.length > 0) return filtered;
        // Fallback: keep sizes uncoloured if the last colour was removed so product isn't left empty
        return prev.map(s => ({ ...s, color: '', color_hex: '', color_id: undefined }));
      });
      return;
    }

    const defaultSizesForColour = sizes.length
      ? [...new Set(sizes.map(s => s.size).filter(Boolean))]
      : presetSizesForSystem(form.size_system).slice(1, 5);
    const chosenSizes = defaultSizesForColour.length ? defaultSizesForColour : ['M', 'L', 'XL'];
    const isFirstColour = colours.length === 0;
    const colourHexVal = hex || '#111827';

    setColours(prev => [
      ...prev,
      {
        color_name: clean,
        color_hex: colourHexVal,
        color_family: extra.family || '',
        color_temp: extra.temp || '',
        is_default: isFirstColour,
        selected_sizes: chosenSizes,
      },
    ]);

    setSizes(prev => {
      // If converting a legacy uncoloured product into its first colour, attach existing uncoloured rows cleanly (preserves barcodes & stock)
      if (isFirstColour && prev.length > 0 && prev.every(s => !String(s.color || '').trim())) {
        return prev.map(s => ({ ...s, color: clean, color_hex: colourHexVal }));
      }
      const existingKeys = new Set(
        prev.map(s => `${String(s.color || '').trim().toLowerCase()}::${String(s.size || '').trim().toUpperCase()}`)
      );
      const additions = chosenSizes
        .filter(sz => !existingKeys.has(`${cleanLower}::${String(sz).trim().toUpperCase()}`))
        .map(sz => defaultVariant(sz, 10, clean, colourHexVal));
      return [...prev, ...additions];
    });
  };

  const toggleSizeForColour = (colourName, sizeVal) => {
    const cleanLower = String(colourName || '').trim().toLowerCase();
    const cleanSizeUpper = String(sizeVal || '').trim().toUpperCase();
    const colObj = colours.find(c => c.color_name.toLowerCase() === cleanLower);
    const currentlyHas = (colObj?.selected_sizes || []).some(s => String(s).toUpperCase() === cleanSizeUpper);

    setColours(prev => prev.map(c => {
      if (c.color_name.toLowerCase() !== cleanLower) return c;
      const nextSizes = currentlyHas
        ? (c.selected_sizes || []).filter(s => String(s).toUpperCase() !== cleanSizeUpper)
        : [...(c.selected_sizes || []), sizeVal];
      return { ...c, selected_sizes: nextSizes };
    }));

    setSizes(prev => {
      if (currentlyHas) {
        return prev.filter(v => !(String(v.color || '').trim().toLowerCase() === cleanLower && String(v.size || '').trim().toUpperCase() === cleanSizeUpper));
      }
      const existsInTable = prev.some(v => String(v.color || '').trim().toLowerCase() === cleanLower && String(v.size || '').trim().toUpperCase() === cleanSizeUpper);
      if (existsInTable) return prev;
      return [...prev, defaultVariant(sizeVal, 10, colObj?.color_name || colourName, colObj?.color_hex || '')];
    });
  };

  const generateColourSizeMatrix = () => {
    if (!colours.length) {
      return toast.error('Add at least one colour first');
    }
    const existingByKey = new Map();
    const uncolouredBySize = new Map();
    sizes.forEach(v => {
      const cKey = String(v.color || '').trim().toLowerCase();
      const sKey = String(v.size || '').trim().toUpperCase();
      if (cKey) existingByKey.set(`${cKey}::${sKey}`, v);
      else if (sKey && !uncolouredBySize.has(sKey)) uncolouredBySize.set(sKey, v);
    });

    const nextRows = [];
    colours.forEach((c, cIdx) => {
      const cSizes = Array.isArray(c.selected_sizes) ? c.selected_sizes : [];
      cSizes.forEach(sz => {
        const key = `${c.color_name.toLowerCase()}::${String(sz).toUpperCase()}`;
        const prev = existingByKey.get(key) || (cIdx === 0 ? uncolouredBySize.get(String(sz).toUpperCase()) : null);
        if (prev) {
          nextRows.push({
            ...prev,
            color: c.color_name,
            color_hex: c.color_hex,
            size: sz,
          });
        } else {
          nextRows.push(defaultVariant(sz, 10, c.color_name, c.color_hex));
        }
      });
    });

    if (!nextRows.length) return toast.error('Select at least one size on at least one colour');
    setSizes(nextRows);
    toast.success(`Synced ${nextRows.length} Colour × Size variant(s) while preserving existing barcodes`);
  };

  const checkBarcodesInModal = async () => {
    const items = sizes.filter(s => s.barcode || s.sku).map(s => ({
      id: s.id || undefined,
      color: s.color || '',
      size: s.size,
      barcode: s.barcode || undefined,
      sku: s.sku || undefined,
    }));
    if (!items.length) return toast.success('All empty codes will be auto-generated uniquely');
    setCheckingBarcodes(true);
    try {
      const res = await api.post('/sizes/admin/check-barcodes', { items });
      const list = res.data?.conflicts || [];
      setBarcodeConflicts(list);
      if (list.length) toast.error(`Found ${list.length} barcode/SKU conflict(s)`);
      else toast.success('All entered barcodes & SKUs are unique');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Barcode check failed');
    } finally {
      setCheckingBarcodes(false);
    }
  };

  const resolveConflictRow = async (variantId) => {
    try {
      const res = await api.post('/sizes/admin/resolve-barcode-conflict', { variant_id: variantId, action: 'generate_new' });
      const updated = res.data?.variant;
      if (updated) {
        setSizes(prev => prev.map(v => v.id === updated.id ? { ...v, barcode: updated.barcode } : v));
        setBarcodeConflicts(prev => prev.filter(c => c.variant_id !== variantId && c.id !== variantId));
        toast.success(res.data?.message || 'Assigned unique barcode');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to resolve conflict');
    }
  };

  const applyBulkToVariants = (field, rawVal) => {
    if (rawVal === '' || rawVal === null || rawVal === undefined) return;
    const val = Number(rawVal);
    if (!Number.isFinite(val) || val < 0) return toast.error('Enter a valid positive number');
    setSizes(prev => prev.map(v => {
      if (variantColourFilter !== 'All' && (v.color || '') !== variantColourFilter) return v;
      return { ...v, [field]: val };
    }));
    toast.success(`Updated ${field === 'stock' ? 'stock' : 'selling price'} for ${variantColourFilter === 'All' ? 'all' : variantColourFilter} variants`);
  };

  const removeExistingImage = async (imgId) => {
    if (!confirm('Delete this image?')) return;
    try {
      await api.delete(`/products/${editProduct.id}/images/${imgId}`);
      setExistingImages(prev => prev.filter(img => img.id !== imgId));
      toast.success('Image deleted');
    } catch { toast.error('Failed to delete image'); }
  };

  const setAsPrimary = async (imgId) => {
    try {
      await api.put(`/products/${editProduct.id}/images/${imgId}/primary`);
      setExistingImages(prev => prev.map(img => ({ ...img, is_primary: img.id === imgId })));
      toast.success('Primary image updated');
    } catch { toast.error('Failed'); }
  };

  const addSize = (explicitSize) => {
    const candidate = explicitSize ? String(explicitSize).trim() : customNewSize.trim();
    const poolSizes = presetSizesForSystem(form.size_system);
    const activeColour = variantColourFilter !== 'All' ? variantColourFilter : (colours[0]?.color_name || '');
    const used = new Set(
      sizes
        .filter(s => !activeColour || (s.color || '').toLowerCase() === activeColour.toLowerCase())
        .map(s => String(s.size).toUpperCase())
    );
    const next = candidate || poolSizes.find(s => !used.has(s.toUpperCase()));
    if (!next) return toast.error('All preset sizes added — type a custom size to add more');
    if (used.has(next.toUpperCase())) return toast.error(`Size ${next} is already in the list${activeColour ? ` for ${activeColour}` : ''}`);
    const matchedHex = colours.find(c => c.color_name === activeColour)?.color_hex || '';
    setSizes(prev => [...prev, defaultVariant(next, 10, activeColour, matchedHex)]);
    if (activeColour) {
      setColours(prev => prev.map(c =>
        c.color_name.toLowerCase() === activeColour.toLowerCase() && !(c.selected_sizes || []).some(s => String(s).toUpperCase() === next.toUpperCase())
          ? { ...c, selected_sizes: [...(c.selected_sizes || []), next] }
          : c
      ));
    }
    if (candidate) setCustomNewSize('');
  };

  const applyTemplateConfig = (templateId) => {
    const tpl = sizeTemplates.find(t => String(t.id) === String(templateId));
    if (!tpl) return;
    setSizeSystemOverridden(true);
    setForm(prev => ({
      ...prev,
      size_system: tpl.size_system || prev.size_system,
      size_template_id: String(tpl.id),
      size_guide_id: tpl.default_guide_id ? String(tpl.default_guide_id) : prev.size_guide_id,
    }));
    const tplSizes = Array.isArray(tpl.sizes) && tpl.sizes.length ? tpl.sizes : ['M'];
    if (colours.length > 0) {
      const existingByKey = new Map(sizes.map(s => [`${String(s.color || '').trim().toLowerCase()}::${String(s.size).trim().toUpperCase()}`, s]));
      const nextRows = [];
      colours.forEach(c => {
        tplSizes.forEach(sz => {
          const prev = existingByKey.get(`${c.color_name.toLowerCase()}::${String(sz).toUpperCase()}`);
          nextRows.push(prev ? { ...prev, color: c.color_name, color_hex: c.color_hex, size: sz } : defaultVariant(sz, 10, c.color_name, c.color_hex));
        });
      });
      setColours(prev => prev.map(c => ({ ...c, selected_sizes: [...tplSizes] })));
      setSizes(nextRows.length ? nextRows : [defaultVariant('M', 10)]);
    } else {
      const existingMap = new Map(sizes.map(s => [String(s.size).toUpperCase(), s]));
      const nextSizes = tplSizes.map(sz => existingMap.get(String(sz).toUpperCase()) || defaultVariant(sz, 10));
      setSizes(nextSizes.length ? nextSizes : [defaultVariant('M', 10)]);
    }
    toast.success(`Applied template: ${tpl.name}`);
  };

  const duplicateRowConfig = (rowIdx) => {
    const src = sizes[rowIdx];
    if (!src) return;
    const suffix = prompt(`Enter new size label to duplicate ${src.color ? `${src.color} / ` : ''}${src.size}'s stock, price & specs into:`, '');
    if (!suffix || !suffix.trim()) return;
    const clean = suffix.trim();
    const srcColLower = String(src.color || '').trim().toLowerCase();
    if (sizes.some(s => String(s.color || '').trim().toLowerCase() === srcColLower && String(s.size).toUpperCase() === clean.toUpperCase())) {
      return toast.error(`Size ${clean} already exists${src.color ? ` for ${src.color}` : ''}`);
    }
    setSizes(prev => [
      ...prev,
      {
        ...defaultVariant(clean, src.stock, src.color || '', src.color_hex || ''),
        selling_price: src.selling_price ?? '',
        extra_price: src.extra_price || 0,
        weight_grams: src.weight_grams || '',
        is_available: src.is_available !== false,
        measurements: { ...(src.measurements || {}) },
      },
    ]);
    if (src.color) {
      setColours(prev => prev.map(c =>
        c.color_name.toLowerCase() === srcColLower && !(c.selected_sizes || []).includes(clean)
          ? { ...c, selected_sizes: [...(c.selected_sizes || []), clean] }
          : c
      ));
    }
    toast.success(`Duplicated size configuration into ${src.color ? `${src.color} / ` : ''}${clean}`);
  };

  const saveCurrentAsTemplate = async () => {
    const name = prompt('Save current size list as reusable Size Template (enter template name):', `${form.title || 'Custom'} Sizes`);
    if (!name || !name.trim()) return;
    try {
      const res = await api.post('/sizes/admin/templates', {
        name: name.trim(),
        size_system: form.size_system,
        sizes: sizes.map(s => s.size),
        default_guide_id: form.size_guide_id ? Number(form.size_guide_id) : null,
      });
      setSizeTemplates(prev => [...prev, res.data]);
      setForm(prev => ({ ...prev, size_template_id: String(res.data.id) }));
      toast.success(`Saved template "${res.data.name}"`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save template');
    }
  };

  const loadProductHistory = async () => {
    if (!editProduct) return;
    if (showInventoryHistory) {
      setShowInventoryHistory(false);
      return;
    }
    try {
      const res = await api.get(`/sizes/admin/product/${editProduct.id}/history`);
      setInventoryHistory(res.data || []);
      setShowInventoryHistory(true);
    } catch {
      toast.error('Failed to load variant inventory history');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const totalImgs = (existingImages.length || 0) + images.length;
    if (!editProduct && !images.length) return toast.error('Please add at least one image');
    if (totalImgs === 0) return toast.error('Product must have at least one image');
    if (!sizes.length) return toast.error('Please add at least one size');
    // Check for duplicate (colour, size) combinations before saving
    const seenPairs = new Set();
    for (const s of sizes) {
      const pairKey = `${String(s.color || '').trim().toLowerCase()}::${String(s.size || '').trim().toUpperCase()}`;
      if (seenPairs.has(pairKey)) {
        return toast.error(`Duplicate variant row found: ${s.color ? `${s.color} / ` : ''}${s.size}. Each Colour × Size row must be unique.`);
      }
      seenPairs.add(pairKey);
    }
    setSaving(true);
    try {
      const fd = new FormData();
      Object.entries(form).forEach(([k, v]) => {
        if (v !== '' && v !== null && v !== undefined) fd.append(k, v);
      });
      const colourLookup = new Map(colours.map(c => [c.color_name.toLowerCase(), c]));
      images.forEach(img => fd.append('images', img));
      const imageMeta = images.map((_, idx) => {
        const cName = newImageColours[idx] || '';
        const matched = cName ? colourLookup.get(cName.toLowerCase()) : null;
        return {
          color_name: cName || null,
          color_hex: matched?.color_hex || null,
          is_primary: existingImages.length === 0 && idx === primaryIdx,
          sort_order: existingImages.length + idx,
          display_order: existingImages.length + idx,
        };
      });
      fd.append('image_meta', JSON.stringify(imageMeta));
      if (editProduct) {
        fd.append('existing_images', JSON.stringify(existingImages.map((img, idx) => ({
          id: img.id,
          color_name: img.color_name || null,
          color_hex: img.color_hex || (img.color_name ? colourLookup.get(img.color_name.toLowerCase())?.color_hex : null) || null,
          is_primary: Boolean(img.is_primary),
          sort_order: idx,
          display_order: idx,
        }))));
      }
      fd.append('colours', JSON.stringify(colours.map((c, idx) => ({
        id: c.id || undefined,
        color_name: c.color_name,
        color_hex: c.color_hex,
        color_family: c.color_family || undefined,
        color_temp: c.color_temp || undefined,
        is_default: Boolean(c.is_default),
        sort_order: idx,
        selected_sizes: c.selected_sizes || [],
      }))));
      const cleanSizes = sizes.map((s, idx) => ({
        id: s.id || undefined,
        color: s.color ? String(s.color).trim() : '',
        color_hex: s.color_hex || (s.color ? colourLookup.get(String(s.color).trim().toLowerCase())?.color_hex : '') || '',
        size: String(s.size).trim(),
        stock: Math.max(0, Number(s.stock || 0)),
        sku: s.sku ? String(s.sku).trim() : undefined,
        barcode: s.barcode ? String(s.barcode).trim() : undefined,
        mrp: s.mrp !== '' && s.mrp !== null && s.mrp !== undefined ? Number(s.mrp) : undefined,
        selling_price: s.selling_price !== '' && s.selling_price !== null && s.selling_price !== undefined ? Number(s.selling_price) : undefined,
        extra_price: Number(s.extra_price || 0),
        weight_grams: s.weight_grams !== '' && s.weight_grams !== null ? Number(s.weight_grams) : undefined,
        is_available: s.is_available !== false,
        sort_order: idx,
        measurements: s.measurements || {},
      }));
      fd.append('variants', JSON.stringify(cleanSizes));
      fd.append('sizes', JSON.stringify(cleanSizes));

      if (editProduct) {
        await api.put(`/admin/products/${editProduct.id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Product updated!');
      } else {
        await api.post('/products', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Product added!');
      }
      setBarcodeConflicts([]);
      setShowForm(false);
      fetchProducts();
    } catch (err) {
      if (err.response?.status === 409 && err.response?.data?.conflicts) {
        setBarcodeConflicts(err.response.data.conflicts);
      }
      toast.error(err.response?.data?.message || 'Failed to save product');
    } finally { setSaving(false); }
  };

  const toggle = async (id, field, currentVal) => {
    try {
      // Use admin route so all admin roles can toggle featured/trending
      await api.put(`/admin/products/${id}`, { [field]: !currentVal });
      fetchProducts();
    } catch { toast.error('Failed to update'); }
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this product permanently?')) return;
    try { await api.delete(`/admin/products/${id}`); toast.success('Product deleted'); fetchProducts(); }
    catch { toast.error('Failed to delete'); }
  };

  const totalPages = Math.ceil(total / LIMIT);
  const totalImageCount = (existingImages.length || 0) + images.length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* ── Toolbar ── */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>

        {/* Row 1: search + filters + add button */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', pointerEvents: 'none' }} />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search title / 6-char ID / barcode..."
                style={{ ...inp, paddingLeft: 32, width: 230 }} />
            </div>
            <select value={genderFilter} onChange={e => setGenderFilter(e.target.value)} style={{ ...inp, width: 140 }}>
              <option value="">All Segments</option>
              {(segments || []).map(seg => (
                <option key={seg.slug} value={seg.slug}>{seg.label}</option>
              ))}
              <option value="unisex">Unisex</option>
            </select>
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ ...inp, width: 130 }}>
              <option value="">All Status</option>
              <option value="approved">✓ Live</option>
              <option value="pending">⏳ Pending</option>
              <option value="rejected">✗ Rejected</option>
            </select>
            <select value={flagFilter} onChange={e => setFlagFilter(e.target.value)} style={{ ...inp, width: 140 }}>
              <option value="">All Products</option>
              <option value="featured">⭐ Featured Only</option>
              <option value="trending">🔥 Trending Only</option>
            </select>
          </div>
          <button onClick={openAdd} className="btn-orange" style={{ padding: '9px 16px', borderRadius: 10, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <Plus size={14} /> Add Product
          </button>
        </div>

        {/* Row 2: bulk action bar — shown when products are selected */}
        {selected.size > 0 && (
          <div style={{ background: '#1a1a18', borderRadius: 10, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: '#c9a96e', flexShrink: 0 }}>
              {selected.size} selected
            </span>
            <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.15)' }} />
            <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', flexShrink: 0 }}>Bulk Actions:</span>
            {[
              { label: '⭐ Mark Featured',    field: 'is_featured', value: true  },
              { label: '✕ Remove Featured',   field: 'is_featured', value: false },
              { label: '🔥 Mark Trending',    field: 'is_trending', value: true  },
              { label: '✕ Remove Trending',   field: 'is_trending', value: false },
              { label: '✓ Approve All',       field: 'status',      value: 'approved' },
            ].map(a => (
              <button key={a.label} onClick={() => bulkAction(a.field, a.value, a.label)} disabled={bulkLoading}
                style={{ padding: '5px 12px', borderRadius: 8, border: '1px solid rgba(255,255,255,0.2)', background: 'transparent', color: '#faf9f7', fontSize: 12, fontWeight: 600, cursor: bulkLoading ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap', opacity: bulkLoading ? 0.5 : 1 }}>
                {a.label}
              </button>
            ))}
            <div style={{ flex: 1 }} />
            <button onClick={bulkDelete} disabled={bulkLoading}
              style={{ padding: '5px 12px', borderRadius: 8, border: '1px solid rgba(239,68,68,0.5)', background: 'transparent', color: '#f87171', fontSize: 12, fontWeight: 600, cursor: bulkLoading ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap' }}>
              🗑 Delete Selected
            </button>
            <button onClick={() => setSelected(new Set())}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.5)', display: 'flex', padding: 4 }}>
              <X size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Form */}
      {showForm && (
        <form onSubmit={handleSubmit} style={{ background: '#fff', borderRadius: 14, border: '1.5px solid #fed7aa', padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: '#111827' }}>{editProduct ? 'Edit Product' : 'Add New Product'}</span>
            <button type="button" onClick={() => setShowForm(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', display: 'flex', padding: 4 }}><X size={18} /></button>
          </div>

          {/* Image Upload & Per-Colour Gallery Tagging Zone */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#6b7280' }}>
                Product Images ({totalImageCount}/{MAX_IMAGES})
                {colours.length > 0 && activeImageColour !== 'All' && ` — Tagging uploads as "${activeImageColour}"`}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {colours.length > 0 && (
                  <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                    {['All', ...colours.map(c => c.color_name)].map(tab => {
                      const count = tab === 'All'
                        ? existingImages.length + previews.length
                        : existingImages.filter(img => (img.color_name || '').toLowerCase() === tab.toLowerCase()).length
                          + newImageColours.filter(cn => (cn || '').toLowerCase() === tab.toLowerCase()).length;
                      const hex = colours.find(c => c.color_name === tab)?.color_hex;
                      return (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setActiveImageColour(tab)}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 5,
                            fontSize: 11, fontWeight: 600, padding: '4px 9px', borderRadius: 999, cursor: 'pointer',
                            border: activeImageColour === tab ? '1.5px solid #c9a96e' : '1px solid #e5e7eb',
                            background: activeImageColour === tab ? '#fffbeb' : '#fff',
                            color: '#111827',
                          }}
                        >
                          {hex && <span style={{ width: 9, height: 9, borderRadius: '50%', background: hex, border: '1px solid rgba(0,0,0,0.2)' }} />}
                          {tab} ({count})
                        </button>
                      );
                    })}
                  </div>
                )}
                {totalImageCount < MAX_IMAGES && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, color: '#c9a96e', cursor: 'pointer' }}>
                    <Upload size={13} /> Upload{activeImageColour !== 'All' ? ` (${activeImageColour})` : ''}
                    <input type="file" accept="image/jpeg,image/jpg,image/png,image/webp" multiple style={{ display: 'none' }} onChange={handleFileInput} />
                  </label>
                )}
              </div>
            </div>

            {/* Drag-drop zone */}
            {totalImageCount < MAX_IMAGES && (
              <div
                onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                style={{ border: `2px dashed ${dragOver ? '#c9a96e' : '#e5e7eb'}`, borderRadius: 12, padding: '20px', textAlign: 'center', background: dragOver ? '#fff7ed' : '#f9fafb', transition: 'all 0.2s', marginBottom: 12 }}>
                <Upload size={24} color={dragOver ? '#c9a96e' : '#9ca3af'} style={{ margin: '0 auto 6px' }} />
                <p style={{ fontSize: 13, color: dragOver ? '#c9a96e' : '#6b7280', fontWeight: 600, marginBottom: 4 }}>
                  {dragOver ? 'Drop images here' : `Drag & drop images${activeImageColour !== 'All' ? ` for ${activeImageColour}` : ' here'}`}
                </p>
                <p style={{ fontSize: 11, color: '#9ca3af' }}>or click &quot;Upload&quot; above &middot; Max {MAX_IMAGES} images &middot; JPG, PNG, WEBP &middot; {MAX_SIZE_MB}MB each</p>
              </div>
            )}

            {/* Image grid */}
            {(existingImages.length > 0 || previews.length > 0) && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: 10 }}>
                {/* Existing images (when editing) */}
                {existingImages.map((img, i) => {
                  if (activeImageColour !== 'All' && (img.color_name || '').toLowerCase() !== activeImageColour.toLowerCase()) return null;
                  return (
                    <div key={img.id} style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', border: img.is_primary ? '2px solid #c9a96e' : '1px solid #e5e7eb', background: '#f9fafb', display: 'flex', flexDirection: 'column' }}>
                      <div style={{ position: 'relative', aspectRatio: '3/4' }}>
                        <img src={img.image_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        {img.is_primary && (
                          <span style={{ position: 'absolute', top: 4, left: 4, background: '#c9a96e', color: '#fff', fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 4 }}>
                            PRIMARY
                          </span>
                        )}
                        <div style={{ position: 'absolute', top: 4, right: 4, display: 'flex', flexDirection: 'column', gap: 3 }}>
                          {!img.is_primary && (
                            <button type="button" onClick={() => setAsPrimary(img.id)} title="Set as primary"
                              style={{ width: 22, height: 22, borderRadius: 6, border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.95)', color: '#c9a96e', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 4px rgba(0,0,0,0.1)' }}>
                              <StarIcon size={11} />
                            </button>
                          )}
                          <button type="button" onClick={() => removeExistingImage(img.id)} title="Delete"
                            style={{ width: 22, height: 22, borderRadius: 6, border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.95)', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 4px rgba(0,0,0,0.1)' }}>
                            <X size={11} />
                          </button>
                        </div>
                      </div>
                      {colours.length > 0 && (
                        <select
                          value={img.color_name || ''}
                          onChange={e => {
                            const val = e.target.value;
                            const matched = colours.find(c => c.color_name === val);
                            setExistingImages(prev => prev.map((x, idx) => idx === i ? { ...x, color_name: val, color_hex: matched?.color_hex || '' } : x));
                          }}
                          style={{ width: '100%', fontSize: 10.5, padding: '4px 6px', border: 'none', borderTop: '1px solid #e5e7eb', background: '#fff', color: '#111827', fontWeight: 600 }}
                        >
                          <option value="">All / Shared</option>
                          {colours.map(c => <option key={c.color_name} value={c.color_name}>{c.color_name}</option>)}
                        </select>
                      )}
                    </div>
                  );
                })}

                {/* New images (to be uploaded) */}
                {previews.map((src, i) => {
                  const tagColour = newImageColours[i] || '';
                  if (activeImageColour !== 'All' && tagColour.toLowerCase() !== activeImageColour.toLowerCase()) return null;
                  return (
                    <div key={`new-${i}`} style={{ position: 'relative', borderRadius: 10, overflow: 'hidden', border: (existingImages.length === 0 && i === primaryIdx) ? '2px solid #c9a96e' : '1px solid #e5e7eb', background: '#f9fafb', display: 'flex', flexDirection: 'column' }}>
                      <div style={{ position: 'relative', aspectRatio: '3/4' }}>
                        <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        {existingImages.length === 0 && i === 0 && (
                          <span style={{ position: 'absolute', top: 4, left: 4, background: '#c9a96e', color: '#fff', fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 4 }}>
                            PRIMARY
                          </span>
                        )}
                        <button type="button" onClick={() => removeNewImage(i)} title="Remove"
                          style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 6, border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.95)', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 4px rgba(0,0,0,0.1)' }}>
                          <X size={11} />
                        </button>
                      </div>
                      {colours.length > 0 && (
                        <select
                          value={tagColour}
                          onChange={e => setNewImageColours(prev => prev.map((x, idx) => idx === i ? e.target.value : x))}
                          style={{ width: '100%', fontSize: 10.5, padding: '4px 6px', border: 'none', borderTop: '1px solid #e5e7eb', background: '#fff', color: '#111827', fontWeight: 600 }}
                        >
                          <option value="">All / Shared</option>
                          {colours.map(c => <option key={c.color_name} value={c.color_name}>{c.color_name}</option>)}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {totalImageCount === 0 && !editProduct && (
              <p style={{ fontSize: 12, color: '#ef4444', marginTop: 8 }}> At least 1 image required</p>
            )}
          </div>

          {/* Fields */}
          <div className="form-grid-2">
            <div className="col-span-2">
              <input
                required
                value={form.title}
                onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                onBlur={() => runAutoDetect(form.category_id, form.title)}
                placeholder="Product Title *"
                style={inp}
              />
            </div>
            <div className="col-span-2">
              <textarea value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))} placeholder="Description (optional)" rows={3} style={{ ...inp, resize: 'none' }} />
            </div>
            <input required type="number" min="1" value={form.price} onChange={e => setForm(p => ({ ...p, price: e.target.value }))} placeholder="Price (₹) *" style={inp} />
            <input type="number" min="0" max="90" value={form.discount_percent} onChange={e => setForm(p => ({ ...p, discount_percent: e.target.value }))} placeholder="Discount %" style={inp} />
            <div className="col-span-2">
              <select
                value={form.category_id}
                onChange={e => {
                  const val = e.target.value;
                  setForm(p => ({ ...p, category_id: val }));
                  runAutoDetect(val, form.title);
                }}
                style={inp}
              >
                <option value="">Select Category</option>
                {categories.map(c => <option key={c.id} value={c.id}>{c.name}{c.gender ? ` (${c.gender})` : ''}</option>)}
              </select>
            </div>
            <div>
              <select value={form.gender} onChange={e => setForm(p => ({ ...p, gender: e.target.value }))} style={inp}>
                {(segments || []).map(seg => (
                  <option key={seg.slug} value={seg.slug}>{seg.label}</option>
                ))}
                <option value="unisex">Unisex</option>
              </select>
            </div>
          </div>

          {/* ── COLOUR & GALLERY MANAGEMENT ── */}
          <div style={{ border: '1px solid #e5e7eb', borderRadius: 12, padding: 16, background: '#ffffff' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <div>
                <h4 style={{ fontSize: 13, fontWeight: 700, color: '#111827', display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
                  <Palette size={15} color="#b45309" /> Colour Variants & Independent Per-Colour Sizes
                </h4>
                <p style={{ fontSize: 11.5, color: '#6b7280', margin: '3px 0 0' }}>
                  Add colours, choose sizes per colour, tag photos above, then generate all Colour × Size variants cleanly.
                </p>
              </div>
              {colours.length > 0 && (
                <button
                  type="button"
                  onClick={generateColourSizeMatrix}
                  style={{ fontSize: 12, fontWeight: 700, background: '#111827', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 14px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <RefreshCw size={12} /> Generate Colour × Size Matrix
                </button>
              )}
            </div>

            {/* Quick Palette Swatches */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {colourPalette.slice(0, 14).map(c => {
                const selectedC = colours.some(x => x.color_name.toLowerCase() === c.name.toLowerCase());
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => addOrToggleColour(c.name, c.hex, c)}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      padding: '5px 10px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, cursor: 'pointer',
                      border: selectedC ? '1.5px solid #111827' : '1px solid #e5e7eb',
                      background: selectedC ? '#111827' : '#f9fafb',
                      color: selectedC ? '#fff' : '#374151',
                    }}
                  >
                    <span style={{ width: 11, height: 11, borderRadius: '50%', background: c.hex, border: '1px solid rgba(0,0,0,0.2)' }} />
                    {c.name}
                    {selectedC && <Check size={11} />}
                  </button>
                );
              })}
            </div>

            {/* Custom Colour Adder */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: colours.length ? 12 : 0 }}>
              <input
                type="color"
                value={customColourHex}
                onChange={e => setCustomColourHex(e.target.value)}
                title="Pick custom colour hex"
                style={{ width: 34, height: 32, padding: 2, borderRadius: 6, border: '1px solid #d1d5db', cursor: 'pointer', background: '#fff' }}
              />
              <input
                value={customColourName}
                onChange={e => setCustomColourName(e.target.value)}
                placeholder="Custom colour name (e.g. Bottle Green)"
                style={{ ...inp, width: 220, padding: '6px 10px', fontSize: 12 }}
              />
              <button
                type="button"
                onClick={() => {
                  if (!customColourName.trim()) return toast.error('Enter a colour name');
                  addOrToggleColour(customColourName.trim(), customColourHex);
                  setCustomColourName('');
                }}
                style={{ fontSize: 12, fontWeight: 600, padding: '6px 12px', borderRadius: 8, border: '1px solid #d1d5db', background: '#fff', color: '#111827', cursor: 'pointer' }}
              >
                + Add Custom Colour
              </button>
            </div>

            {/* Configured Colours List with Independent Sizes */}
            {colours.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {colours.map((c) => {
                  const pool = [...new Set([...presetSizesForSystem(form.size_system), ...(c.selected_sizes || [])])];
                  const photoCount = existingImages.filter(img => (img.color_name || '').toLowerCase() === c.color_name.toLowerCase()).length
                    + newImageColours.filter(cn => (cn || '').toLowerCase() === c.color_name.toLowerCase()).length;
                  return (
                    <div key={c.color_name} style={{ border: '1px solid #e5e7eb', borderRadius: 10, padding: 10, background: '#fcfbfa' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ width: 16, height: 16, borderRadius: '50%', background: c.color_hex, border: '1px solid rgba(0,0,0,0.25)' }} />
                          <span style={{ fontSize: 12.5, fontWeight: 700, color: '#111827' }}>{c.color_name}</span>
                          <span style={{ fontSize: 11, color: '#6b7280', fontFamily: 'monospace' }}>{c.color_hex}</span>
                          <span style={{ fontSize: 11, color: photoCount ? '#15803d' : '#b45309', fontWeight: 600 }}>
                            {photoCount} photo{photoCount === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => setColours(prev => prev.map(x => ({ ...x, is_default: x.color_name === c.color_name })))}
                            style={{ fontSize: 11, padding: '3px 8px', borderRadius: 6, border: '1px solid #d1d5db', background: c.is_default ? '#fef3c7' : '#fff', color: c.is_default ? '#92400e' : '#4b5563', fontWeight: 600, cursor: 'pointer' }}
                          >
                            {c.is_default ? '★ Default Colour' : 'Set Default'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveImageColour(c.color_name)}
                            style={{ fontSize: 11, padding: '3px 8px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', color: '#111827', fontWeight: 600, cursor: 'pointer' }}
                          >
                            Upload Photos ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => addOrToggleColour(c.color_name)}
                            style={{ padding: 4, border: 'none', background: 'none', color: '#ef4444', cursor: 'pointer' }}
                            title="Remove colour"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
                        <span style={{ fontSize: 11, color: '#6b7280', marginRight: 4 }}>Available Sizes:</span>
                        {pool.map(sz => {
                          const active = (c.selected_sizes || []).includes(sz);
                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => toggleSizeForColour(c.color_name, sz)}
                              style={{
                                fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 6, cursor: 'pointer',
                                border: active ? '1.5px solid #c9a96e' : '1px solid #e5e7eb',
                                background: active ? '#111827' : '#fff',
                                color: active ? '#fff' : '#6b7280',
                              }}
                            >
                              {sz}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* ── PRODUCT SIZE & VARIANT CONFIGURATION (Module 2 & 3) ── */}
          <div style={{ border: '1px solid #e5e7eb', borderRadius: 12, padding: 16, background: '#fcfbfa' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <div>
                <h4 style={{ fontSize: 13, fontWeight: 700, color: '#111827', display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
                  <Ruler size={15} color="#b45309" /> Product Size Configuration
                </h4>
                <p style={{ fontSize: 11.5, color: '#6b7280', margin: '3px 0 0' }}>
                  Configure category-appropriate sizes, SKUs, EAN-13 barcodes, stock, weights & measurements.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {detectedHint && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 600, background: '#fef3c7', color: '#92400e', padding: '4px 10px', borderRadius: 999 }}>
                    <Sparkles size={11} /> Auto: {detectedHint.size_system === 'numerical_waist' ? 'Numerical Waist' : detectedHint.size_system === 'custom' ? 'Custom Size' : 'Letter Sizes'} ({detectedHint.garment_group})
                  </span>
                )}
                {editProduct && (
                  <button type="button" onClick={loadProductHistory}
                    style={{ fontSize: 11.5, fontWeight: 600, color: '#374151', background: '#fff', border: '1px solid #d1d5db', borderRadius: 8, padding: '6px 10px', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <History size={12} /> {showInventoryHistory ? 'Hide History' : 'Inventory History'}
                  </button>
                )}
              </div>
            </div>

            {/* Config Selectors */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 10, marginBottom: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>Size System (Overridable)</label>
                <select
                  value={form.size_system}
                  onChange={e => {
                    const sys = e.target.value;
                    setSizeSystemOverridden(true);
                    setForm(p => ({ ...p, size_system: sys }));
                  }}
                  style={inp}
                >
                  <option value="letter">Letter Sizes (XS – XXXXL)</option>
                  <option value="numerical_waist">Numerical Waist (26 – 46)</option>
                  <option value="custom">Custom / Free Size</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>Apply Size Template</label>
                <select
                  value={form.size_template_id}
                  onChange={e => applyTemplateConfig(e.target.value)}
                  style={inp}
                >
                  <option value="">-- Choose Reusable Template --</option>
                  {sizeTemplates.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.size_system === 'numerical_waist' ? 'Waist' : t.size_system === 'custom' ? 'Custom' : 'Letter'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>Assigned Size Guide</label>
                <select
                  value={form.size_guide_id}
                  onChange={e => setForm(p => ({ ...p, size_guide_id: e.target.value }))}
                  style={inp}
                >
                  <option value="">Auto-match by Category</option>
                  {sizeGuides.map(g => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#4b5563', marginBottom: 4 }}>Fit Type</label>
                <select
                  value={form.fit_type}
                  onChange={e => setForm(p => ({ ...p, fit_type: e.target.value }))}
                  style={inp}
                >
                  {FIT_TYPES.map(ft => <option key={ft} value={ft}>{ft}</option>)}
                </select>
              </div>
            </div>

            {/* Quick Actions Bar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <input
                  value={customNewSize}
                  onChange={e => setCustomNewSize(e.target.value)}
                  placeholder={form.size_system === 'numerical_waist' ? 'Custom waist e.g. 31' : 'Custom size e.g. 3XL'}
                  style={{ ...inp, width: 170, padding: '6px 10px', fontSize: 12 }}
                />
                <button type="button" onClick={() => addSize(customNewSize)}
                  style={{ fontSize: 12, color: '#fff', background: '#111827', border: 'none', borderRadius: 8, padding: '7px 12px', cursor: 'pointer', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Plus size={12} /> Add Size
                </button>
                <button type="button" onClick={() => runAutoDetect(form.category_id, form.title, true)}
                  style={{ fontSize: 11.5, color: '#92400e', background: '#fef3c7', border: '1px solid #fde68a', borderRadius: 8, padding: '6px 10px', cursor: 'pointer', fontWeight: 600 }}>
                  Auto-Detect Sizes
                </button>
              </div>

              <button type="button" onClick={saveCurrentAsTemplate}
                style={{ fontSize: 11.5, color: '#374151', background: '#fff', border: '1px solid #d1d5db', borderRadius: 8, padding: '6px 10px', cursor: 'pointer', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Copy size={12} /> Save Config as Template
              </button>
            </div>

            {/* Bulk Edit & Barcode Uniqueness Toolbar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10, padding: '8px 10px', background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {colours.length > 0 && (
                  <select value={variantColourFilter} onChange={e => setVariantColourFilter(e.target.value)} style={{ ...inp, width: 135, padding: '5px 8px', fontSize: 11.5 }}>
                    <option value="All">All Colours ({sizes.length})</option>
                    {colours.map(c => <option key={c.color_name} value={c.color_name}>{c.color_name}</option>)}
                  </select>
                )}
                <input
                  type="number" min="0" value={bulkStock} onChange={e => setBulkStock(e.target.value)}
                  placeholder="Bulk Stock" style={{ ...inp, width: 92, padding: '5px 8px', fontSize: 11.5 }}
                />
                <button type="button" onClick={() => applyBulkToVariants('stock', bulkStock)}
                  style={{ fontSize: 11, fontWeight: 600, padding: '5px 9px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>
                  Apply Stock
                </button>
                <input
                  type="number" min="0" value={bulkSellingPrice} onChange={e => setBulkSellingPrice(e.target.value)}
                  placeholder="Bulk Price ₹" style={{ ...inp, width: 102, padding: '5px 8px', fontSize: 11.5 }}
                />
                <button type="button" onClick={() => applyBulkToVariants('selling_price', bulkSellingPrice)}
                  style={{ fontSize: 11, fontWeight: 600, padding: '5px 9px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer' }}>
                  Apply Price
                </button>
              </div>
              <button
                type="button"
                disabled={checkingBarcodes}
                onClick={checkBarcodesInModal}
                style={{ fontSize: 11, fontWeight: 600, padding: '5px 10px', borderRadius: 6, border: '1px solid #d1d5db', background: '#fff', color: '#111827', cursor: 'pointer' }}
              >
                {checkingBarcodes ? 'Checking...' : 'Check Barcode Uniqueness'}
              </button>
            </div>

            {barcodeConflicts.length > 0 && (
              <div style={{ marginBottom: 10, padding: 10, borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 6 }}>
                  <AlertTriangle size={14} /> Barcode / SKU Conflict Detected (Existing production codes protected)
                </div>
                {barcodeConflicts.map((c, cIdx) => (
                  <div key={cIdx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, padding: '4px 0', borderTop: cIdx ? '1px solid #fee2e2' : 'none' }}>
                    <span>
                      Code <code>{c.barcode || c.sku}</code> ({c.color ? `${c.color} / ` : ''}{c.size}) already used by{' '}
                      {(c.conflicts || []).map(x => `${x.product_title || x.sku || 'another variant'} [${x.barcode || x.sku}]`).join(', ') || c.message}
                    </span>
                    {c.variant_id && (
                      <button
                        type="button"
                        onClick={() => resolveConflictRow(c.variant_id)}
                        style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 6, border: '1px solid #991b1b', background: '#fff', color: '#991b1b', cursor: 'pointer' }}
                      >
                        Generate Unique Barcode
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Live Per-Colour & Per-Size Stock Distribution Matrix */}
            {sizes.length > 0 && (() => {
              const byColour = new Map();
              const bySize = new Map();
              for (const s of sizes) {
                const stk = s.is_available !== false ? Math.max(0, Number(s.stock || 0)) : 0;
                const cName = (s.color || '').trim() || 'Default';
                if (!byColour.has(cName)) byColour.set(cName, { total: 0, inStockSizes: 0, hex: s.color_hex || '#111827' });
                const cg = byColour.get(cName);
                cg.total += stk;
                if (stk > 0) cg.inStockSizes += 1;

                const szKey = String(s.size || '').trim();
                if (!bySize.has(szKey)) bySize.set(szKey, { total: 0, inStockCount: 0, totalCount: 0 });
                const sg = bySize.get(szKey);
                sg.total += stk;
                sg.totalCount += 1;
                if (stk > 0) sg.inStockCount += 1;
              }
              return (
                <div style={{ marginBottom: 10, padding: '8px 10px', background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {colours.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, fontSize: 11 }}>
                      <strong style={{ color: '#4b5563' }}>By Colour:</strong>
                      {Array.from(byColour.entries()).map(([cn, info]) => (
                        <button
                          key={cn}
                          type="button"
                          onClick={() => setVariantColourFilter(variantColourFilter === cn ? 'All' : cn)}
                          style={{
                            display: 'inline-flex', alignItems: 'center', gap: 5,
                            padding: '2px 8px', borderRadius: 999, cursor: 'pointer', fontWeight: 600,
                            border: variantColourFilter === cn ? '1.5px solid #111827' : '1px solid #e5e7eb',
                            background: info.total > 0 ? '#f0fdf4' : '#fef2f2',
                            color: info.total > 0 ? '#166534' : '#b91c1c',
                          }}
                        >
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: info.hex, border: '1px solid rgba(0,0,0,0.2)' }} />
                          {cn}: {info.total} pcs
                        </button>
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, fontSize: 11 }}>
                    <strong style={{ color: '#4b5563' }}>By Size:</strong>
                    {Array.from(bySize.entries()).map(([sz, info]) => (
                      <span
                        key={sz}
                        style={{
                          padding: '2px 8px', borderRadius: 6, fontWeight: 600,
                          background: info.total <= 0 ? '#fef2f2' : info.inStockCount < info.totalCount ? '#fffbeb' : '#f0fdf4',
                          color: info.total <= 0 ? '#b91c1c' : info.inStockCount < info.totalCount ? '#92400e' : '#166534',
                          border: `1px solid ${info.total <= 0 ? '#fecaca' : info.inStockCount < info.totalCount ? '#fde68a' : '#bbf7d0'}`,
                        }}
                      >
                        {sz}: {info.total <= 0 ? 'Out of Stock (0)' : colours.length > 0 ? `${info.inStockCount}/${info.totalCount} colours (${info.total})` : `${info.total} pcs`}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* Variant Table */}
            <div style={{ overflowX: 'auto', border: '1px solid #e5e7eb', borderRadius: 10, background: '#fff' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#f9fafb', borderBottom: '1px solid #e5e7eb', color: '#4b5563', textAlign: 'left' }}>
                    {colours.length > 0 && <th style={{ padding: '8px 8px', minWidth: 110 }}>Colour</th>}
                    <th style={{ padding: '8px 10px', minWidth: 92 }}>Size</th>
                    <th style={{ padding: '8px 8px', width: 76 }}>Stock</th>
                    <th style={{ padding: '8px 8px', width: 96 }}>Status</th>
                    <th style={{ padding: '8px 8px', minWidth: 110 }}>SKU (auto)</th>
                    <th style={{ padding: '8px 8px', minWidth: 120 }}>Barcode (EAN-13)</th>
                    <th style={{ padding: '8px 8px', width: 84 }}>Selling ₹</th>
                    <th style={{ padding: '8px 8px', width: 76 }}>+Price ₹</th>
                    <th style={{ padding: '8px 8px', width: 72 }}>Wt (g)</th>
                    <th style={{ padding: '8px 8px', width: 125 }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sizes.map((s, i) => {
                    if (variantColourFilter !== 'All' && (s.color || '') !== variantColourFilter) return null;
                    const presetList = presetSizesForSystem(form.size_system);
                    const inPreset = presetList.includes(s.size);
                    const measKeys = form.size_system === 'numerical_waist'
                      ? ['waist', 'hip', 'inseam', 'outseam', 'thigh', 'leg_opening']
                      : ['chest', 'shoulder', 'length', 'sleeve'];
                    const isMeasOpen = expandedMeasureIdx === i;
                    const outOfStock = Number(s.stock) <= 0 || s.is_available === false;
                    return (
                      <Fragment key={s.id || `var-${i}`}>
                        <tr style={{ borderBottom: '1px solid #f3f4f6', opacity: s.is_available === false ? 0.6 : 1 }}>
                          {colours.length > 0 && (
                            <td style={{ padding: '7px 8px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                <span style={{ width: 10, height: 10, borderRadius: '50%', flexShrink: 0, background: s.color_hex || colours.find(c => c.color_name === s.color)?.color_hex || '#d1d5db', border: '1px solid rgba(0,0,0,0.2)' }} />
                                <select
                                  value={s.color || ''}
                                  onChange={e => {
                                    const cName = e.target.value;
                                    const matched = colours.find(c => c.color_name === cName);
                                    setSizes(prev => prev.map((x, idx) => idx === i ? { ...x, color: cName, color_hex: matched?.color_hex || '' } : x));
                                  }}
                                  style={{ ...inp, padding: '5px 6px', fontSize: 11.5, fontWeight: 600 }}
                                >
                                  <option value="">Default</option>
                                  {colours.map(c => <option key={c.color_name} value={c.color_name}>{c.color_name}</option>)}
                                </select>
                              </div>
                            </td>
                          )}
                          <td style={{ padding: '7px 8px' }}>
                            {inPreset && form.size_system !== 'custom' ? (
                              <select
                                value={s.size}
                                onChange={e => setSizes(prev => prev.map((x, idx) => idx === i ? { ...x, size: e.target.value } : x))}
                                style={{ ...inp, padding: '5px 8px', fontSize: 12, fontWeight: 700 }}
                              >
                                {presetList.map(sz => <option key={sz} value={sz}>{sz}</option>)}
                              </select>
                            ) : (
                              <input
                                value={s.size}
                                onChange={e => setSizes(prev => prev.map((x, idx) => idx === i ? { ...x, size: e.target.value } : x))}
                                style={{ ...inp, padding: '5px 8px', fontSize: 12, fontWeight: 700 }}
                              />
                            )}
                          </td>
                          <td style={{ padding: '7px 6px' }}>
                            <input
                              type="number"
                              min="0"
                              value={s.stock}
                              onChange={e => setSizes(prev => prev.map((x, idx) => idx === i ? { ...x, stock: e.target.value } : x))}
                              style={{ ...inp, padding: '5px 8px', fontSize: 12 }}
                            />
                          </td>
                          <td style={{ padding: '7px 6px' }}>
                            <button
                              type="button"
                              onClick={() => setSizes(prev => prev.map((x, idx) => idx === i ? { ...x, is_available: !(x.is_available !== false) } : x))}
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                borderRadius: 6,
                                padding: '4px 8px',
                                border: '1px solid',
                                cursor: 'pointer',
                                borderColor: outOfStock ? '#fecaca' : '#bbf7d0',
                                background: outOfStock ? '#fef2f2' : '#f0fdf4',
                                color: outOfStock ? '#b91c1c' : '#15803d',
                              }}
                            >
                              {s.is_available === false ? 'Disabled' : Number(s.stock) <= 0 ? 'Out of Stock' : 'Available'}
                            </button>
                          </td>
                          <td style={{ padding: '7px 6px' }}>
                            <input
                              value={s.sku || ''}
                              onChange={e => setSizes(prev => prev.map((x, idx) => idx === i ? { ...x, sku: e.target.value } : x))}
                              placeholder="Auto SKU"
                              style={{ ...inp, padding: '5px 8px', fontSize: 11.5, fontFamily: 'monospace' }}
                            />
                          </td>
                          <td style={{ padding: '7px 6px' }}>
                            <input
                              value={s.barcode || ''}
                              onChange={e => setSizes(prev => prev.map((x, idx) => idx === i ? { ...x, barcode: e.target.value } : x))}
                              placeholder="Auto EAN-13"
                              style={{ ...inp, padding: '5px 8px', fontSize: 11.5, fontFamily: 'monospace' }}
                            />
                          </td>
                          <td style={{ padding: '7px 6px' }}>
                            <input
                              type="number"
                              min="0"
                              value={s.selling_price ?? ''}
                              onChange={e => setSizes(prev => prev.map((x, idx) => idx === i ? { ...x, selling_price: e.target.value } : x))}
                              placeholder={form.price || 'Base'}
                              style={{ ...inp, padding: '5px 8px', fontSize: 12 }}
                            />
                          </td>
                          <td style={{ padding: '7px 6px' }}>
                            <input
                              type="number"
                              value={s.extra_price ?? 0}
                              onChange={e => setSizes(prev => prev.map((x, idx) => idx === i ? { ...x, extra_price: e.target.value } : x))}
                              placeholder="0"
                              style={{ ...inp, padding: '5px 8px', fontSize: 12 }}
                            />
                          </td>
                          <td style={{ padding: '7px 6px' }}>
                            <input
                              type="number"
                              min="0"
                              value={s.weight_grams ?? ''}
                              onChange={e => setSizes(prev => prev.map((x, idx) => idx === i ? { ...x, weight_grams: e.target.value } : x))}
                              placeholder="g"
                              style={{ ...inp, padding: '5px 8px', fontSize: 12 }}
                            />
                          </td>
                          <td style={{ padding: '7px 8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <button
                                type="button"
                                onClick={() => setExpandedMeasureIdx(isMeasOpen ? null : i)}
                                title="Size Measurements (inches)"
                                style={{ fontSize: 10.5, padding: '4px 7px', borderRadius: 6, border: '1px solid #e5e7eb', background: isMeasOpen ? '#111827' : '#fff', color: isMeasOpen ? '#fff' : '#374151', cursor: 'pointer', fontWeight: 600 }}
                              >
                                Specs
                              </button>
                              <button
                                type="button"
                                onClick={() => duplicateRowConfig(i)}
                                title="Duplicate size config"
                                style={{ padding: 4, borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', color: '#4b5563', cursor: 'pointer', display: 'flex' }}
                              >
                                <Copy size={12} />
                              </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const rem = sizes[i];
                                    setSizes(prev => prev.filter((_, idx) => idx !== i));
                                    if (rem?.color) {
                                      setColours(prev => prev.map(c =>
                                        c.color_name.toLowerCase() === String(rem.color).trim().toLowerCase()
                                          ? { ...c, selected_sizes: (c.selected_sizes || []).filter(sz => String(sz).toUpperCase() !== String(rem.size).toUpperCase()) }
                                          : c
                                      ));
                                    }
                                  }}
                                  title="Remove size"
                                  style={{ padding: 4, borderRadius: 6, border: 'none', background: 'none', color: '#ef4444', cursor: 'pointer', display: 'flex' }}
                                >
                                  <X size={13} />
                                </button>
                            </div>
                          </td>
                        </tr>
                        {isMeasOpen && (
                          <tr key={`meas-${i}`} style={{ background: '#fafafa', borderBottom: '1px solid #e5e7eb' }}>
                            <td colSpan={colours.length > 0 ? 10 : 9} style={{ padding: '10px 12px' }}>
                              <div style={{ fontSize: 11, fontWeight: 600, color: '#4b5563', marginBottom: 6 }}>
                                Actual Garment Measurements for Size {s.size} (inches) — optional override over Size Guide:
                              </div>
                              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                {measKeys.map(k => (
                                  <div key={k} style={{ minWidth: 100 }}>
                                    <label style={{ display: 'block', fontSize: 10, color: '#6b7280', textTransform: 'capitalize', marginBottom: 2 }}>{k.replace('_', ' ')}</label>
                                    <input
                                      type="number"
                                      step="0.1"
                                      value={s.measurements?.[k] ?? ''}
                                      onChange={e => {
                                        const val = e.target.value;
                                        setSizes(prev => prev.map((x, idx) => idx === i ? { ...x, measurements: { ...(x.measurements || {}), [k]: val === '' ? undefined : Number(val) } } : x));
                                      }}
                                      placeholder="in"
                                      style={{ ...inp, padding: '4px 8px', fontSize: 12, width: 92 }}
                                    />
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {showInventoryHistory && editProduct && (
              <div style={{ marginTop: 12, border: '1px solid #e5e7eb', borderRadius: 10, background: '#fff', padding: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#111827', marginBottom: 8 }}>Recent Size Inventory Movements</div>
                {!inventoryHistory.length ? (
                  <p style={{ fontSize: 11.5, color: '#6b7280', margin: 0 }}>No variant stock changes recorded yet.</p>
                ) : (
                  <div style={{ maxHeight: 170, overflowY: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11.5 }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid #e5e7eb', color: '#6b7280', textAlign: 'left' }}>
                          <th style={{ padding: '4px 6px' }}>Colour</th>
                          <th style={{ padding: '4px 6px' }}>Size</th>
                          <th style={{ padding: '4px 6px' }}>SKU</th>
                          <th style={{ padding: '4px 6px' }}>Change</th>
                          <th style={{ padding: '4px 6px' }}>Stock</th>
                          <th style={{ padding: '4px 6px' }}>Reason</th>
                          <th style={{ padding: '4px 6px' }}>Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {inventoryHistory.map(h => (
                          <tr key={h.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                            <td style={{ padding: '4px 6px', fontWeight: 600 }}>{h.color || '—'}</td>
                            <td style={{ padding: '4px 6px', fontWeight: 700 }}>{h.size}</td>
                            <td style={{ padding: '4px 6px', fontFamily: 'monospace' }}>{h.sku || '—'}</td>
                            <td style={{ padding: '4px 6px', fontWeight: 700, color: h.change_qty >= 0 ? '#15803d' : '#b91c1c' }}>
                              {h.change_qty >= 0 ? `+${h.change_qty}` : h.change_qty}
                            </td>
                            <td style={{ padding: '4px 6px' }}>{h.stock_before} → {h.stock_after}</td>
                            <td style={{ padding: '4px 6px' }}>{h.reason}{h.reference_id ? ` (${h.reference_id})` : ''}</td>
                            <td style={{ padding: '4px 6px', color: '#6b7280' }}>{new Date(h.created_at).toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button type="submit" disabled={saving} className="btn-orange" style={{ padding: '10px 24px', borderRadius: 10, fontSize: 13 }}>
              {saving ? 'Saving...' : editProduct ? 'Update Product' : 'Add Product'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} style={{ padding: '10px 24px', borderRadius: 10, fontSize: 13, border: '1.5px solid #e5e7eb', background: '#fff', cursor: 'pointer', color: '#374151' }}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Products Table */}
      <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #f3f4f6', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: '#f9fafb' }}>
                <th style={{ padding: '10px 14px', width: 36 }}>
                  <input type="checkbox"
                    checked={products.length > 0 && selected.size === products.length}
                    onChange={toggleSelectAll}
                    style={{ accentColor: '#c9a96e', width: 15, height: 15, cursor: 'pointer' }} />
                </th>
                {['Product', 'Category', 'Gender', 'Price', 'Status', 'Appears In Sections', 'Featured', 'Trending', 'Actions'].map(h => (
                  <th key={h} style={{ textAlign: 'left', padding: '10px 14px', fontSize: 11, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.06em', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}><td colSpan={10} style={{ padding: '10px 14px' }}><div className="skeleton" style={{ height: 32, borderRadius: 8 }} /></td></tr>
                ))
              ) : products.map(p => (
                <tr key={p.id} style={{ borderTop: '1px solid #f9fafb', background: selected.has(p.id) ? '#fffbeb' : 'transparent' }}
                  onMouseEnter={e => { if (!selected.has(p.id)) e.currentTarget.style.background = '#fafafa'; }}
                  onMouseLeave={e => { e.currentTarget.style.background = selected.has(p.id) ? '#fffbeb' : 'transparent'; }}>
                  {/* Checkbox */}
                  <td style={{ padding: '10px 14px' }}>
                    <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggleSelect(p.id)}
                      style={{ accentColor: '#c9a96e', width: 15, height: 15, cursor: 'pointer' }} />
                  </td>
                  {/* Product */}
                  <td style={{ padding: '10px 14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <img src={p.primary_image || 'https://placehold.co/40x48/f9fafb/9ca3af?text=IMG'} alt=""
                        style={{ width: 38, height: 46, objectFit: 'cover', borderRadius: 8, flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, color: '#111827', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap' }}>
                          {p.product_code && (
                            <button
                              type="button"
                              onClick={() => { navigator.clipboard?.writeText(p.product_code); toast.success(`Copied Product ID ${p.product_code}`); }}
                              title="Click to copy 6-char Unique Product ID"
                              style={{
                                display: 'inline-flex', alignItems: 'center', gap: 4,
                                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                                fontSize: 10.5, fontWeight: 700, letterSpacing: '0.06em',
                                color: '#111827', background: '#f3f4f6',
                                border: '1px solid #e5e7eb', borderRadius: 5,
                                padding: '1px 6px', cursor: 'pointer',
                              }}
                            >
                              {p.product_code}
                              <Copy size={9} style={{ color: '#6b7280' }} />
                            </button>
                          )}
                          <span style={{ fontSize: 10.5, color: '#9ca3af' }}>#{p.id}</span>
                          {p.total_stock !== undefined && (
                            <span style={{ fontSize: 10, fontWeight: 600, color: Number(p.total_stock) > 0 ? '#15803d' : '#dc2626', background: Number(p.total_stock) > 0 ? '#f0fdf4' : '#fef2f2', padding: '1px 5px', borderRadius: 4 }}>
                              {Number(p.total_stock)} in stock
                            </span>
                          )}
                          {Number(p.colour_count) > 0 && (
                            <span style={{ fontSize: 10, fontWeight: 600, color: '#92400e', background: '#fef3c7', padding: '1px 5px', borderRadius: 4 }}>
                              {p.colour_count} colour{Number(p.colour_count) > 1 ? 's' : ''}
                            </span>
                          )}
                          {Number(p.variant_count) > 0 && (
                            <span style={{ fontSize: 10, color: '#6b7280' }}>
                              {p.in_stock_variants ?? 0}/{p.variant_count} avail
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  {/* Category */}
                  <td style={{ padding: '10px 14px', color: '#6b7280', whiteSpace: 'nowrap', fontSize: 12 }}>{p.category_name || '—'}</td>
                  {/* Gender */}
                  <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                    <span style={{ padding: '3px 8px', borderRadius: 100, fontSize: 10, fontWeight: 600, textTransform: 'capitalize', background: p.gender === 'women' ? '#fce7f3' : p.gender === 'men' ? '#f0fdf4' : '#e0f2fe', color: p.gender === 'women' ? '#be185d' : p.gender === 'men' ? '#15803d' : '#0369a1' }}>
                      {(segments || []).find(s => s.slug === p.gender)?.label || p.gender || 'Men'}
                    </span>
                  </td>
                  {/* Price */}
                  <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                    <span style={{ fontWeight: 700, color: '#111827' }}>₹{p.discount_percent > 0 ? Math.round(p.price * (1 - p.discount_percent / 100)) : p.price}</span>
                    {p.discount_percent > 0 && <span style={{ fontSize: 11, color: '#9ca3af', textDecoration: 'line-through', marginLeft: 4 }}>₹{p.price}</span>}
                  </td>
                  {/* Status */}
                  <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                    <span style={{ padding: '3px 8px', borderRadius: 100, fontSize: 10, fontWeight: 600, background: p.status === 'approved' ? '#f0fdf4' : p.status === 'rejected' ? '#fef2f2' : '#fefce8', color: p.status === 'approved' ? '#15803d' : p.status === 'rejected' ? '#dc2626' : '#a16207' }}>
                      {p.status === 'approved' ? '✓ Live' : p.status === 'rejected' ? '✗ Rejected' : '⏳ Pending'}
                    </span>
                    {p.status === 'pending' && (
                      <button onClick={async () => { try { await api.put(`/admin/products/${p.id}`, { status: 'approved' }); fetchProducts(); toast.success('Approved!'); } catch { toast.error('Failed'); } }}
                        style={{ marginLeft: 6, fontSize: 10, fontWeight: 600, color: '#15803d', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}>
                        Approve
                      </button>
                    )}
                  </td>
                  {/* Sections this product appears in */}
                  <td style={{ padding: '10px 14px', maxWidth: 200 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {getProductSections(p).length === 0 ? (
                        <span style={{ fontSize: 11, color: '#d1d5db', fontStyle: 'italic' }}>None</span>
                      ) : getProductSections(p).map(sec => (
                        <span key={sec.label} style={{ fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 100, background: sec.color, color: sec.text, whiteSpace: 'nowrap' }}>
                          {sec.label}
                        </span>
                      ))}
                    </div>
                  </td>
                  {/* Featured toggle */}
                  <td style={{ padding: '10px 14px' }}>
                    <button onClick={() => toggle(p.id, 'is_featured', p.is_featured)}
                      style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 8, fontSize: 11, fontWeight: 700, border: 'none', cursor: 'pointer', transition: 'all 0.15s', background: p.is_featured ? '#fef9c3' : '#f3f4f6', color: p.is_featured ? '#854d0e' : '#9ca3af', whiteSpace: 'nowrap' }}>
                      {p.is_featured ? '⭐ Featured' : '+ Feature'}
                    </button>
                  </td>
                  {/* Trending toggle */}
                  <td style={{ padding: '10px 14px' }}>
                    <button onClick={() => toggle(p.id, 'is_trending', p.is_trending)}
                      style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 8, fontSize: 11, fontWeight: 700, border: 'none', cursor: 'pointer', transition: 'all 0.15s', background: p.is_trending ? '#fee2e2' : '#f3f4f6', color: p.is_trending ? '#991b1b' : '#9ca3af', whiteSpace: 'nowrap' }}>
                      {p.is_trending ? '🔥 Trending' : '+ Trending'}
                    </button>
                  </td>
                  {/* Actions */}
                  <td style={{ padding: '10px 14px' }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(`${p.title} (ID: ${p.product_code || p.id})\nPrice: Rs.${Number(p.discount_price || p.price || 0).toLocaleString('en-IN')}\nShop now: https://shriramclothings.in/product/${p.product_code || p.id}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Share product link with photo on WhatsApp"
                        style={{ width: 30, height: 30, borderRadius: 8, border: 'none', cursor: 'pointer', background: '#ecfdf5', color: '#16a34a', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}
                      >
                        <Share2 size={13} />
                      </a>
                      <a
                        href={`/product/${p.product_code || p.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Open product page"
                        style={{ width: 30, height: 30, borderRadius: 8, border: 'none', cursor: 'pointer', background: '#f3f4f6', color: '#374151', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}
                      >
                        <ExternalLink size={13} />
                      </a>
                      <button onClick={() => openEdit(p)} title="Edit product"
                        style={{ width: 30, height: 30, borderRadius: 8, border: 'none', cursor: 'pointer', background: '#fff7ed', color: '#c9a96e', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Pencil size={13} />
                      </button>
                      <button onClick={() => handleDelete(p.id)} title="Delete product"
                        style={{ width: 30, height: 30, borderRadius: 8, border: 'none', cursor: 'pointer', background: '#fef2f2', color: '#f87171', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && !products.length && (
                <tr><td colSpan={10} style={{ padding: '48px', textAlign: 'center', color: '#9ca3af', fontSize: 13 }}>No products found. Try adjusting your filters.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div style={{ padding: '12px 16px', borderTop: '1px solid #f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13 }}>
            <span style={{ color: '#9ca3af' }}>{total} products</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} style={{ padding: '5px 12px', borderRadius: 8, border: '1.5px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 12, opacity: page === 1 ? 0.4 : 1 }}>Prev</button>
              <span style={{ padding: '5px 10px', color: '#6b7280' }}>{page} / {totalPages}</span>
              <button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} style={{ padding: '5px 12px', borderRadius: 8, border: '1.5px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 12, opacity: page === totalPages ? 0.4 : 1 }}>Next</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
