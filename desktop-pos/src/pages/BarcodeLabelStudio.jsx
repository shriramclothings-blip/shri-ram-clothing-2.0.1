import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Search,
  RefreshCw,
  Barcode,
  QrCode,
  Printer,
  Eye,
  Wand2,
  Save,
  Layers,
  LayoutGrid,
  CheckSquare,
  Square,
  Trash2,
  PackageSearch,
  Ruler,
} from 'lucide-react';
import { api, formatINR, resolveImageUrl } from '../services/api';
import { buildInternalVariantBarcode, buildVariantSku } from '../services/barcodeEngine';
import {
  LABEL_PRESETS,
  buildLabelSheetHtml,
  buildSingleLabelPreviewHtml,
  resolveLabelSize,
} from '../services/labelSheet';

const STATUS_OPTIONS = [
  ['all', 'All products'],
  ['approved', 'Published / approved'],
  ['draft', 'Drafts'],
  ['hidden', 'Hidden'],
  ['archived', 'Archived'],
];

const PRINTER_STORAGE_KEY = 'pos_label_printer';

export default function BarcodeLabelStudio({ user, notify, settings, focusProductId, onCatalogChanged }) {
  // Catalogue
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sizeFilter, setSizeFilter] = useState('');
  const [onlyMissing, setOnlyMissing] = useState(false);

  // Template / printing configuration
  const [template, setTemplate] = useState('barcode'); // barcode | qr
  const [presetId, setPresetId] = useState('50x25');
  const [customW, setCustomW] = useState('50');
  const [customH, setCustomH] = useState('25');
  const [scope, setScope] = useState('variants'); // variants | master
  const [printMode, setPrintMode] = useState('roll'); // roll | sheet
  const [symbology, setSymbology] = useState('auto');
  const [guides, setGuides] = useState(false);
  const [gapMm, setGapMm] = useState('2');
  const [qrPayload, setQrPayload] = useState('code'); // code | url

  // Hardware
  const [printers, setPrinters] = useState([]);
  const [printerName, setPrinterName] = useState('');

  // Selection & per-row overrides
  const [selection, setSelection] = useState(() => new Set());
  const [edits, setEdits] = useState({}); // `${pid}::${vid}` -> { sku, barcode }
  const [quantities, setQuantities] = useState({}); // key -> qty
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [previewDoc, setPreviewDoc] = useState('');
  const iframeRef = useRef(null);

  // dimensions for the preview iframe (3× scale in px)
  const SCALE = 3;
  const PX_PER_MM = 3.7795;
  const previewW = Math.round(labelSize.w * SCALE * PX_PER_MM);
  const previewH = Math.round(labelSize.h * SCALE * PX_PER_MM);

  const perms = user?.permissions || [];
  const isAdmin = ['super_admin', 'admin', 'business_owner', 'store_admin'].includes(String(user?.role || '').toLowerCase());
  const canEdit = isAdmin || perms.includes('pos.product_edit') || perms.includes('erp.manage_inventory');

  const brandBlock = useMemo(() => {
    const company = settings?.company || {};
    return {
      brandName: company.brand_name || company.company_name || 'SHRI RAM CLOTHINGS',
      brandShort: 'SRC',
    };
  }, [settings]);

  const labelSize = useMemo(
    () => resolveLabelSize(presetId, customW, customH),
    [presetId, customW, customH]
  );

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/pos/enterprise/products', {
        params: { status: statusFilter, limit: 300 },
      });
      const rows = res.data?.products || [];
      setProducts(rows);
      if (focusProductId) {
        const focused = rows.find((p) => String(p.id) === String(focusProductId));
        if (focused) {
          const keys = new Set(
            (focused.variants || []).map((v) => `${focused.id}::${v.id || v.size}`)
          );
          setSelection(keys);
        }
      }
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to load products for label printing');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, focusProductId, notify]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (window.posDesktop?.listPrinters) {
          const list = await window.posDesktop.listPrinters();
          if (alive) setPrinters((list || []).map((p) => p.name || p.displayName).filter(Boolean));
        }
      } catch (_) {}
      const saved = localStorage.getItem(PRINTER_STORAGE_KEY) || settings?.label_printer || '';
      if (alive && saved) setPrinterName(saved);
    })();
    return () => {
      alive = false;
    };
  }, [settings?.label_printer]);

  const variantKey = (p, v) => `${p.id}::${v.id || v.size}`;

  const effectiveVariantCodes = useCallback(
    (p, v, idx) => {
      const key = variantKey(p, v);
      const edit = edits[key] || {};
      const sku = edit.sku !== undefined ? edit.sku : (v.sku || buildVariantSku(p.product_code, v.size, v.color));
      const barcode =
        edit.barcode !== undefined ? edit.barcode : (v.barcode || buildInternalVariantBarcode(p.id, idx + 1));
      return { sku, barcode };
    },
    [edits]
  );

  const masterCode = (p) => String(p.barcode || p.product_code || p.id).trim();
  const masterSku = (p) => String(p.sku || p.product_code || '').trim();

  const distinctSizes = useMemo(() => {
    const set = new Set();
    products.forEach((p) => (p.variants || []).forEach((v) => v.size && set.add(String(v.size))));
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [products]);

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (q) {
        const hay = `${p.title || ''} ${p.product_code || ''} ${p.barcode || ''}`.toLowerCase();
        const variantHay = (p.variants || [])
          .map((v) => `${v.sku || ''} ${v.barcode || ''} ${v.size || ''}`)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q) && !variantHay.includes(q)) return false;
      }
      return true;
    });
  }, [products, search]);

  const variantRows = useCallback(
    (p) =>
      (p.variants || []).map((v, idx) => ({ v, idx, key: variantKey(p, v) })).filter(({ v, key }) => {
        if (sizeFilter && String(v.size) !== sizeFilter) return false;
        if (onlyMissing && v.barcode && v.sku && edits[key]?.barcode) return false;
        return true;
      }),
    [sizeFilter, onlyMissing, edits]
  );

  const allSelectableKeys = useMemo(() => {
    const keys = [];
    visibleProducts.forEach((p) => {
      if (scope === 'master') {
        keys.push(`${p.id}::master`);
      } else {
        variantRows(p).forEach(({ key }) => keys.push(key));
      }
    });
    return keys;
  }, [visibleProducts, scope, variantRows]);

  const masterKeyOf = (p) => `${p.id}::master`;
  const productByKey = useMemo(() => {
    const map = new Map();
    products.forEach((p) => {
      map.set(`${p.id}::master`, { p, v: null, idx: -1 });
      (p.variants || []).forEach((v, idx) => map.set(variantKey(p, v), { p, v, idx }));
    });
    return map;
  }, [products]);

  const buildLabelItems = useCallback(
    (keys) => {
      const items = [];
      keys.forEach((key) => {
        const entry = productByKey.get(key);
        if (!entry) return;
        const { p, v, idx } = entry;
        const qty = Math.max(1, Math.min(200, Number(quantities[key]) || 1));
        const item =
          v === null
            ? {
                title: p.title,
                subtitle: `ID ${p.product_code || p.id} · ${p.category_name || 'Apparel'}`,
                code: template === 'qr' && qrPayload === 'url'
                  ? `https://shriramclothings.in/product/${p.product_code || p.id}`
                  : masterCode(p),
                codeText: masterSku(p) || masterCode(p),
                priceText: formatINR(p.selling_price),
              }
            : (() => {
                const codes = effectiveVariantCodes(p, v, idx);
                return {
                  title: p.title,
                  subtitle: `${v.color ? `${v.color} · ` : ''}Size ${v.size}`,
                  code: template === 'qr' && qrPayload === 'url'
                    ? `https://shriramclothings.in/product/${p.product_code || p.id}`
                    : codes.barcode,
                  codeText: codes.sku || codes.barcode,
                  priceText: formatINR(v.selling_price || p.selling_price),
                };
              })();
        for (let i = 0; i < qty; i += 1) items.push(item);
      });
      return items;
    },
    [productByKey, quantities, template, qrPayload, effectiveVariantCodes]
  );

  const selectedItemKeys = useMemo(() => allSelectableKeys.filter((k) => selection.has(k)), [allSelectableKeys, selection]);

  const labelItems = useMemo(() => buildLabelItems(selectedItemKeys), [buildLabelItems, selectedItemKeys]);

  const dirtyProductIds = useMemo(() => {
    const ids = new Set();
    Object.keys(edits).forEach((key) => {
      const pid = String(key.split('::')[0]);
      const entry = productByKey.get(key);
      if (entry && entry.v) ids.add(pid);
    });
    return Array.from(ids);
  }, [edits, productByKey]);

  const toggleKey = (key) => {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleProductAll = (p) => {
    setSelection((prev) => {
      const next = new Set(prev);
      const keys = scope === 'master' ? [masterKeyOf(p)] : variantRows(p).map(({ key }) => key);
      const allSelected = keys.every((k) => next.has(k));
      keys.forEach((k) => (allSelected ? next.delete(k) : next.add(k)));
      return next;
    });
  };

  const selectAllVisible = () => setSelection(new Set(allSelectableKeys));
  const clearSelection = () => setSelection(new Set());

  const selectMissingBarcodes = () => {
    const keys = new Set();
    visibleProducts.forEach((p) => {
      if (scope === 'master') {
        if (!p.barcode) keys.add(masterKeyOf(p));
      } else {
        (p.variants || []).forEach((v) => {
          if (!v.barcode) keys.add(variantKey(p, v));
        });
      }
    });
    setSelection(keys);
    if (!keys.size) notify('info', 'Every label already has a barcode saved.');
  };

  const generateMissingCodes = () => {
    const nextEdits = { ...edits };
    let filled = 0;
    products.forEach((p) => {
      (p.variants || []).forEach((v, idx) => {
        const key = variantKey(p, v);
        if (!v.barcode && !nextEdits[key]?.barcode) {
          nextEdits[key] = {
            ...nextEdits[key],
            barcode: buildInternalVariantBarcode(p.id, idx + 1),
          };
          filled += 1;
        }
        if (!v.sku && !nextEdits[key]?.sku) {
          nextEdits[key] = {
            ...nextEdits[key],
            sku: buildVariantSku(p.product_code, v.size, v.color),
          };
          filled += 1;
        }
      });
    });
    setEdits(nextEdits);
    notify(filled ? 'success' : 'info', filled ? `Prepared ${filled} missing barcode/SKU value(s) — review & press Save to Catalog.` : 'No missing SKU/barcode values found.');
  };

  const setEdit = (key, field, value) => {
    setEdits((prev) => ({ ...prev, [key]: { ...(prev[key] || {}), [field]: value } }));
  };

  const discardEdits = () => {
    setEdits({});
    notify('info', 'Unsaved barcode/SKU changes discarded.');
  };

  const saveEditsToCatalog = async () => {
    if (!dirtyProductIds.length) return notify('info', 'Nothing to save — no barcode/SKU changes staged.');
    setSaving(true);
    let saved = 0;
    const failures = [];
    for (const pid of dirtyProductIds) {
      const p = products.find((x) => String(x.id) === String(pid));
      if (!p) continue;
      const payloadVariants = (p.variants || []).map((v, idx) => {
        const key = variantKey(p, v);
        const edit = edits[key] || {};
        return {
          size: v.size,
          color: v.color || '',
          stock: Number(v.stock || 0),
          extra_price: Number(v.extra_price || 0),
          low_stock_threshold: Number(v.low_stock_threshold ?? 5),
          sku: edit.sku !== undefined ? edit.sku : (v.sku || buildVariantSku(p.product_code, v.size, v.color)),
          barcode: edit.barcode !== undefined ? edit.barcode : (v.barcode || buildInternalVariantBarcode(p.id, idx + 1)),
        };
      });
      try {
        const fd = new FormData();
        fd.append('variants', JSON.stringify(payloadVariants));
        fd.append('sizes', JSON.stringify(payloadVariants));
        await api.put(`/products/${p.id}`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        saved += 1;
      } catch (err) {
        failures.push(`${p.title}: ${err?.response?.data?.message || err.message}`);
      }
    }
    setSaving(false);
    if (failures.length) notify('error', `Saved ${saved}, failed ${failures.length}. ${failures[0]}`);
    else notify('success', `Barcode/SKU changes saved for ${saved} product(s) & synced to central catalog.`);
    if (saved > 0) {
      setEdits({});
      await loadProducts();
      onCatalogChanged && onCatalogChanged();
    }
  };

  const buildSheetConfig = () => ({
    template,
    mode: printMode,
    w: labelSize.w,
    h: labelSize.h,
    guides,
    gapMm: Math.max(0, Math.min(10, Number(gapMm) || 0)),
    symbology,
    brand: brandBlock,
  });

  const handlePreviewSheet = async (itemsOverride) => {
    const items = itemsOverride || labelItems;
    if (!items.length) return notify('info', 'Select at least one product/variant label to preview.');
    try {
      const html = await buildLabelSheetHtml(items, buildSheetConfig());
      if (window.posDesktop?.previewHtml) {
        await window.posDesktop.previewHtml({ html, title: `${template === 'qr' ? 'QR' : 'Barcode'} Label Sheet Preview — Shri Ram Clothings`, pageType: printMode === 'roll' ? 'label-roll' : 'a4' });
      } else {
        const w = window.open('', '_blank');
        if (w) {
          w.document.write(html);
          w.document.close();
        } else notify('error', 'Popup blocked — allow popups to preview labels.');
      }
    } catch (err) {
      notify('error', `Preview failed: ${err.message}`);
    }
  };

  const handlePrint = async (itemsOverride, silentNotice) => {
    const items = itemsOverride || labelItems;
    if (!items.length) return notify('info', 'Select at least one product/variant label to print.');
    setPrinting(true);
    try {
      const html = await buildLabelSheetHtml(items, buildSheetConfig());
      let result = null;
      if (window.posDesktop?.printHtml) {
        result = await window.posDesktop.printHtml({
          html,
          deviceName: printerName || '',
          silent: true,
          copies: 1,
          pageType: printMode === 'roll' ? 'label-roll' : 'label-sheet',
          labelWidthMm: labelSize.w,
          labelHeightMm: labelSize.h,
        });
      } else {
        const w = window.open('', '_blank');
        if (!w) throw new Error('Popup blocked — allow popups or run the desktop app for printing.');
        w.document.write(`${html.replace('</body>', '<script>window.onload=function(){setTimeout(function(){window.print();},350);}</script></body>')}`);
        w.document.close();
        result = { success: true };
      }
      if (result && result.success === false) notify('error', `Print failed: ${result.error || 'cancelled'}`);
      else notify('success', silentNotice || `${items.length} ${template === 'qr' ? 'QR' : 'barcode'} label(s) sent to ${printerName || 'default printer'}.`);
    } catch (err) {
      notify('error', `Print failed: ${err.message}`);
    } finally {
      setPrinting(false);
    }
  };

  const printAllProducts = async () => {
    const items = buildLabelItems(allSelectableKeys);
    if (!items.length) return notify('info', 'No products matched the current filters.');
    await handlePrint(items, `Bulk print queued: ${items.length} label(s) for every product${scope === 'variants' ? ' variant' : ''}.`);
  };

  // Live single-label preview
  useEffect(() => {
    let alive = true;
    (async () => {
      const firstKey = selectedItemKeys[0] || allSelectableKeys[0];
      const entry = firstKey ? productByKey.get(firstKey) : null;
      if (!entry) {
        setPreviewHtml('');
        return;
      }
      const { p, v, idx } = entry;
      const item =
        v === null
          ? {
              title: p.title,
              subtitle: `ID ${p.product_code || p.id}`,
              code: template === 'qr' && qrPayload === 'url' ? `https://shriramclothings.in/product/${p.product_code || p.id}` : masterCode(p),
              codeText: masterSku(p) || masterCode(p),
              priceText: formatINR(p.selling_price),
            }
          : (() => {
              const codes = effectiveVariantCodes(p, v, idx);
              return {
                title: p.title,
                subtitle: `Size ${v.size}${v.color ? ` · ${v.color}` : ''}`,
                code: template === 'qr' && qrPayload === 'url' ? `https://shriramclothings.in/product/${p.product_code || p.id}` : codes.barcode,
                codeText: codes.sku || codes.barcode,
                priceText: formatINR(v.selling_price || p.selling_price),
              };
            })();
      try {
        const html = await buildSingleLabelPreviewHtml(item, buildSheetConfig());
        if (alive) setPreviewDoc(html);
      } catch (_) {
        if (alive) setPreviewDoc('');
      }
    })();
    return () => {
      alive = false;
    };
  }, [selectedItemKeys, allSelectableKeys, productByKey, template, symbology, qrPayload, labelSize.w, labelSize.h, printMode, guides, brandBlock, effectiveVariantCodes]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* HEADER */}
      <div className="card" style={{ padding: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2 style={{ fontSize: 17, fontWeight: 800 }}>Barcode & QR Label Printing Studio</h2>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Print scannable {labelSize.w} × {labelSize.h} mm product stickers with Shri Ram Clothings branding, price & SKU — single labels, sizewise variant runs or the entire catalogue at once.
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn btn-outline" onClick={loadProducts} disabled={loading}>
              <RefreshCw size={14} /> {loading ? 'Loading…' : 'Refresh'}
            </button>
            <button className="btn btn-outline" onClick={() => handlePreviewSheet()}>
              <Eye size={14} /> Preview Sheet
            </button>
            <button className="btn btn-blue" onClick={() => handlePrint()} disabled={printing}>
              <Printer size={15} /> Print Selected ({labelItems.length})
            </button>
            <button className="btn btn-navy" onClick={printAllProducts} disabled={printing}>
              <Layers size={15} /> Print All Products
            </button>
          </div>
        </div>
      </div>

      {/* CONFIGURATION STRIP */}
      <div className="card" style={{ padding: 14, display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ minWidth: 250, flex: 1 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6, letterSpacing: '0.04em', color: 'var(--text-secondary)' }}>
            1 · TEMPLATE
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={template === 'barcode' ? 'btn btn-navy' : 'btn btn-outline'}
              onClick={() => setTemplate('barcode')}
            >
              <Barcode size={15} /> Barcode Label
            </button>
            <button
              type="button"
              className={template === 'qr' ? 'btn btn-navy' : 'btn btn-outline'}
              onClick={() => setTemplate('qr')}
            >
              <QrCode size={15} /> QR Code Label
            </button>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <select className="select" style={{ width: 190 }} value={symbology} onChange={(e) => setSymbology(e.target.value)} disabled={template === 'qr'}>
              <option value="auto">Symbology: Auto (EAN13 / Code128)</option>
              <option value="code128">Force Code128</option>
              <option value="ean13">Force EAN-13</option>
            </select>
            {template === 'qr' && (
              <select className="select" style={{ width: 210 }} value={qrPayload} onChange={(e) => setQrPayload(e.target.value)}>
                <option value="code">QR encodes scan code (POS-scannable)</option>
                <option value="url">QR encodes website product URL</option>
              </select>
            )}
          </div>
        </div>

        <div style={{ minWidth: 250, flex: 1 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6, letterSpacing: '0.04em', color: 'var(--text-secondary)' }}>
            2 · LABEL SIZE
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Ruler size={15} style={{ color: '#6B7280' }} />
            <select className="select" style={{ width: 240 }} value={presetId} onChange={(e) => setPresetId(e.target.value)}>
              {LABEL_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
            {presetId === 'custom' && (
              <>
                <input type="number" min="20" max="120" className="input" style={{ width: 84 }} value={customW} onChange={(e) => setCustomW(e.target.value)} placeholder="W mm" />
                <span style={{ fontWeight: 700 }}>×</span>
                <input type="number" min="12" max="80" className="input" style={{ width: 84 }} value={customH} onChange={(e) => setCustomH(e.target.value)} placeholder="H mm" />
              </>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className={printMode === 'roll' ? 'btn btn-navy' : 'btn btn-outline'} style={{ fontSize: 12 }} onClick={() => setPrintMode('roll')}>
              Label Printer (roll)
            </button>
            <button type="button" className={printMode === 'sheet' ? 'btn btn-navy' : 'btn btn-outline'} style={{ fontSize: 12 }} onClick={() => setPrintMode('sheet')}>
              <LayoutGrid size={13} /> A4 Sticker Sheet
            </button>
            {printMode === 'sheet' && (
              <>
                <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 5 }}>
                  Gap
                  <input type="number" min="0" max="10" className="input" style={{ width: 62 }} value={gapMm} onChange={(e) => setGapMm(e.target.value)} /> mm
                </label>
                <label style={{ fontSize: 11.5, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <input type="checkbox" checked={guides} onChange={(e) => setGuides(e.target.checked)} /> Cut guides
                </label>
              </>
            )}
          </div>
        </div>

        <div style={{ minWidth: 250, flex: 1 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6, letterSpacing: '0.04em', color: 'var(--text-secondary)' }}>
            3 · LABEL SCOPE & PRINTER
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select className="select" style={{ width: 190 }} value={scope} onChange={(e) => { setScope(e.target.value); setSelection(new Set()); }}>
              <option value="variants">One sticker per size variant</option>
              <option value="master">One master sticker per product</option>
            </select>
            <select className="select" style={{ width: 220 }} value={printerName} onChange={(e) => { setPrinterName(e.target.value); localStorage.setItem(PRINTER_STORAGE_KEY, e.target.value); }}>
              <option value="">Windows default printer</option>
              {(printers || []).map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-outline" style={{ fontSize: 12 }} onClick={selectAllVisible}><CheckSquare size={13} /> Select All Filtered</button>
            <button className="btn btn-outline" style={{ fontSize: 12 }} onClick={selectMissingBarcodes}><PackageSearch size={13} /> Select Missing Barcode</button>
            <button className="btn btn-outline" style={{ fontSize: 12 }} onClick={clearSelection}><Square size={13} /> Clear Selection</button>
          </div>
        </div>
      </div>

      {/* PREVIEW + EDIT/SAVE BAR */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 340px) 1fr', gap: 12, alignItems: 'stretch' }}>
        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 800 }}>
            Live Label Preview — {labelSize.w} × {labelSize.h} mm
          </div>

          {/* Dark stage — iframe renders the standalone preview doc at exact scale */}
          <div style={{
            background: '#1e293b',
            borderRadius: 10,
            padding: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 180,
            overflow: 'hidden',
          }}>
            {previewDoc ? (
              <iframe
                ref={iframeRef}
                srcDoc={previewDoc}
                scrolling="no"
                style={{
                  border: 'none',
                  width:  previewW,
                  height: previewH,
                  display: 'block',
                  borderRadius: 2,
                  flexShrink: 0,
                }}
                title="Label Preview"
              />
            ) : (
              <div style={{ color: '#94A3B8', fontSize: 12 }}>
                Select a product below to preview its label.
              </div>
            )}
          </div>

          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Preview is shown at 3× real size. The printed label will be exactly {labelSize.w} × {labelSize.h} mm with the Shri Ram Clothings logo, price, product name, size/colour, barcode, and SKU code.
          </div>
        </div>

        <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 800 }}>Barcode & SKU Maintenance</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-outline" style={{ fontSize: 12 }} onClick={generateMissingCodes}>
                <Wand2 size={13} /> Auto-generate Missing Codes
              </button>
              {canEdit && (
                <button className="btn btn-green" style={{ fontSize: 12 }} disabled={saving || !dirtyProductIds.length} onClick={saveEditsToCatalog}>
                  <Save size={13} /> {saving ? 'Saving…' : `Save ${dirtyProductIds.length || ''} Product(s) to Catalog`}
                </button>
              )}
              {Object.keys(edits).length > 0 && (
                <button className="btn btn-outline" style={{ fontSize: 12 }} onClick={discardEdits}>
                  <Trash2 size={13} /> Discard Edits
                </button>
              )}
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            Edit any SKU or barcode inline before printing — changed values are used on the stickers immediately and can be saved back to the central catalogue so every POS counter and the website stay in sync.
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 12 }}>
            <span className="badge badge-slate">Catalogue: {products.length} product(s)</span>
            <span className="badge badge-blue">Selected labels: {labelItems.length}</span>
            <span className="badge badge-amber">Unsaved edits: {Object.keys(edits).length}</span>
          </div>
        </div>
      </div>

      {/* PRODUCT / VARIANT MATRIX */}
      <div className="card" style={{ padding: 14 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadProducts();
            }}
            style={{ display: 'flex', gap: 6 }}
          >
            <input
              className="input"
              style={{ width: 260, height: 34 }}
              placeholder="Search name, ID, SKU, barcode or size…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button className="btn btn-outline" type="submit"><Search size={14} /></button>
          </form>
          <select className="select" style={{ width: 180 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            {STATUS_OPTIONS.map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
          <select className="select" style={{ width: 170 }} value={sizeFilter} onChange={(e) => setSizeFilter(e.target.value)}>
            <option value="">All sizes</option>
            {distinctSizes.map((s) => (
              <option key={s} value={s}>Size {s}</option>
            ))}
          </select>
          <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} />
            Only rows missing barcode/SKU
          </label>
        </div>

        <div className="table-wrap">
          <table className="pos-table">
            <thead>
              <tr>
                <th style={{ width: 44 }}>Print</th>
                <th>Product / Variant</th>
                <th>Price</th>
                <th>SKU (editable)</th>
                <th>Barcode (editable)</th>
                <th style={{ width: 76 }}>Qty</th>
              </tr>
            </thead>
            <tbody>
              {visibleProducts.map((p) => {
                const rows = variantRows(p);
                const productKeys = scope === 'master' ? [masterKeyOf(p)] : rows.map(({ key }) => key);
                const allProductSelected = productKeys.length > 0 && productKeys.every((k) => selection.has(k));
                if (scope === 'variants' && sizeFilter && rows.length === 0) return null;
                return (
                  <React.Fragment key={p.id}>
                    <tr style={{ background: 'var(--bg-subtle)' }}>
                      <td>
                        <input
                          type="checkbox"
                          checked={allProductSelected}
                          onChange={() => toggleProductAll(p)}
                          title="Select every label row of this product"
                        />
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <img src={resolveImageUrl(p.primary_image || p.images?.[0])} alt="" style={{ width: 38, height: 38, borderRadius: 6, objectFit: 'cover', background: '#F8FAFC' }} />
                          <div>
                            <div style={{ fontWeight: 700 }}>{p.title}</div>
                            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              ID <strong>{p.product_code || p.id}</strong> · {p.category_name || 'Apparel'} · {p.brand_name || 'Shri Ram Clothings'} · Stock {p.total_stock}
                              {scope === 'master' && p.barcode ? ` · Master barcode ${p.barcode}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={{ fontWeight: 700 }}>{formatINR(p.selling_price)}</td>
                      <td colSpan={3} style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {scope === 'master'
                          ? 'Master sticker uses the product barcode / product ID code.'
                          : `${rows.length} size label row(s) below`}
                      </td>
                    </tr>
                    {scope === 'master' ? null : rows.map(({ v, idx, key }) => {
                      const codes = effectiveVariantCodes(p, v, idx);
                      return (
                        <tr key={key}>
                          <td>
                            <input type="checkbox" checked={selection.has(key)} onChange={() => toggleKey(key)} />
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center', paddingLeft: 8 }}>
                              <span className={`badge ${Number(v.stock) > 0 ? 'badge-green' : 'badge-red'}`}>
                                {v.size}
                              </span>
                              {v.color ? <span className="badge badge-slate">{v.color}</span> : null}
                              <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Stock {v.stock}</span>
                            </div>
                          </td>
                          <td>{formatINR(v.selling_price || p.selling_price)}</td>
                          <td>
                            <input
                              className="input"
                              style={{ padding: '4px 6px', width: 190 }}
                              value={codes.sku}
                              onChange={(e) => setEdit(key, 'sku', e.target.value)}
                            />
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                              <input
                                className="input"
                                style={{ padding: '4px 6px', width: 170 }}
                                value={codes.barcode}
                                onChange={(e) => setEdit(key, 'barcode', e.target.value)}
                              />
                              <button
                                type="button"
                                className="btn btn-outline"
                                style={{ padding: '4px 7px' }}
                                title="Regenerate internal barcode for this variant"
                                onClick={() => setEdit(key, 'barcode', buildInternalVariantBarcode(p.id, idx + 1))}
                              >
                                <Wand2 size={13} />
                              </button>
                            </div>
                          </td>
                          <td>
                            <input
                              type="number"
                              min="1"
                              max="200"
                              className="input"
                              style={{ width: 68, padding: '4px 6px' }}
                              value={quantities[key] ?? 1}
                              onChange={(e) => setQuantities((prev) => ({ ...prev, [key]: Math.max(1, Number(e.target.value) || 1) }))}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })}
              {!loading && !visibleProducts.length && (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: 24 }}>No products match the current filters.</td></tr>
              )}
              {loading && (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: 24 }}>Loading catalogue…</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
