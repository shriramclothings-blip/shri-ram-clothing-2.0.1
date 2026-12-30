import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ShoppingCart,
  ShoppingBag,
  Store,
  FileText,
  Package,
  Trash2,
  Plus,
  Minus,
  UserPlus,
  User,
  Banknote,
  Smartphone,
  CreditCard,
  Building2,
  Split,
  Pause,
  Printer,
  MessageCircle,
  Check,
  Search,
  Mail,
  X,
  History,
  Barcode,
  AlertTriangle,
  Heart,
  ArrowRight,
  TrendingUp,
  Award,
  Monitor,
} from 'lucide-react';
import { api, resolveImageUrl, formatINR } from '../services/api';
import {
  pushCfdState,
  subscribeCfdCustomerActions,
  playCfdChime,
} from '../services/cfdBridge';
import { generateUuid, enqueueOfflineTransaction } from '../services/syncEngine';
import { buildThermalReceiptHtml, buildA4FallbackHtml } from '../services/receiptPrinter';
import { sendUnifiedInvoiceWhatsapp, hasLocalDeviceWhatsapp } from '../services/posWhatsappBridge';
import DesktopEmployeeVerifyModal from '../components/DesktopEmployeeVerifyModal';

function resolveItemUnitPrice(product, variant = null) {
  if (variant && variant.variant_price != null && Number(variant.variant_price) > 0) {
    return Number(variant.variant_price);
  }
  const base = Number(product?.selling_price ?? product?.discount_price ?? product?.price ?? product?.mrp ?? 0);
  const extra = variant ? Math.round(Number(variant.extra_price || 0)) : 0;
  return Math.max(0, base + extra);
}

export default function NewSalePage({
  user,
  isOnline,
  settings,
  deviceInfo,
  deviceFingerprint,
  products,
  dashboardKpis,
  searchQuery,
  barcodeTrigger,
  onSaleCompleted,
  onNavigate,
  notify,
}) {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedSizeFilter, setSelectedSizeFilter] = useState('');
  const [cart, setCart] = useState([]);
  const [invoiceDiscount, setInvoiceDiscount] = useState(0);
  const [empVerifyModalOpen, setEmpVerifyModalOpen] = useState(false);
  const [empPrivilege, setEmpPrivilege] = useState(null);
  const [empPrivilegeCalc, setEmpPrivilegeCalc] = useState(null);
  const gstRate = 0;

  useEffect(() => {
    let cancelled = false;
    if (!empPrivilege || !cart.length || !isOnline) {
      setEmpPrivilegeCalc(null);
      if (empPrivilege && !cart.length) setInvoiceDiscount(0);
      return;
    }
    api.post('/v1/employee-benefits/calculate', {
      channel: 'website_pos',
      employee_id: empPrivilege.employee.id,
      card_id: empPrivilege.card?.id || undefined,
      items: cart.map((c) => ({
        product_id: c.product_id,
        price: c.unit_price,
        quantity: c.qty,
      })),
    })
      .then((res) => {
        if (cancelled) return;
        setEmpPrivilegeCalc(res.data || null);
        if (res.data?.applied) {
          setInvoiceDiscount(Number(res.data.discount_amount || 0));
        } else {
          setInvoiceDiscount(0);
        }
      })
      .catch(() => {
        if (!cancelled) setEmpPrivilegeCalc(null);
      });
    return () => { cancelled = true; };
  }, [cart, empPrivilege, isOnline]);

  const billingCounterMeta = useMemo(() => {
    const dev = deviceInfo || settings?.current_device || {};
    const co = settings?.company || {};
    const storeId = dev.store_id || settings?.active_store_id || null;
    const counterId = dev.counter_id || settings?.active_counter_id || null;
    const rawCounterKey = dev.counter_code || (counterId ? `counter-${counterId}` : 'main-counter');
    const counterKey = String(rawCounterKey).trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'main-counter';
    const storeName = dev.store_name || settings?.active_store_name || co.company_name || 'Shri Ram Clothings';
    const counterLabel =
      (dev.counter_name ? (dev.counter_code ? `${dev.counter_code} — ${dev.counter_name}` : dev.counter_name) : null) ||
      settings?.active_counter_name ||
      (dev.device_code ? `POS Counter (${dev.device_code})` : 'Main Billing Counter');
    const addr =
      dev.effective_billing_address ||
      settings?.active_counter_billing_address ||
      [dev.counter_billing_address || dev.store_address || co.address, dev.counter_city || dev.store_city || co.city, dev.counter_state || dev.store_state || co.state, dev.counter_pincode || dev.store_pincode || co.pincode]
        .filter(Boolean)
        .join(', ') ||
      'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001';
    return { storeId, counterId, counterKey, storeName, counterLabel, address: addr };
  }, [deviceInfo, settings]);

  // Customer
  const [customer, setCustomer] = useState({ name: 'Walk-in Customer', phone: '', email: '', id: null, is_walkin: true });
  const [custSearchQ, setCustSearchQ] = useState('');
  const [custSuggestions, setCustSuggestions] = useState([]);
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustForm, setNewCustForm] = useState({ name: '', phone: '', email: '' });
  const [custHistoryModal, setCustHistoryModal] = useState(null);

  // Payment
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [cashReceived, setCashReceived] = useState('');
  const [upiRef, setUpiRef] = useState('');
  const [upiConfirmed, setUpiConfirmed] = useState(false);
  const [youpiModal, setYoupiModal] = useState({ open: false, loading: false, session: null, error: '' });
  const [youpiCountdown, setYoupiCountdown] = useState(0);
  // Customer Facing Display (Multi-Monitor HDMI / USB / Touch) state
  const [cfdDockOpen, setCfdDockOpen] = useState(false);
  const [cfdDisplays, setCfdDisplays] = useState([]);
  const [cfdSelectedDisplayId, setCfdSelectedDisplayId] = useState('');
  const [cfdStatus, setCfdStatus] = useState({ open: false });
  const [cfdTouchEnabled, setCfdTouchEnabled] = useState(true);
  const [cfdForcedMode, setCfdForcedMode] = useState('auto');
  const [cfdPromoMessage, setCfdPromoMessage] = useState('New Festive Collection In Store — Pay via Direct UPI (0% Fee)');
  const [cfdStandQr, setCfdStandQr] = useState(null);
  const [cfdCompletedSale, setCfdCompletedSale] = useState(null);
  const [cfdSoundEnabled, setCfdSoundEnabled] = useState(true);
  const [cardRef, setCardRef] = useState('');
  const [bankRef, setBankRef] = useState('');
  const [splitPayments, setSplitPayments] = useState([
    { method: 'cash', amount: '', reference: '' },
    { method: 'upi', amount: '', reference: '' },
  ]);

  // Modals & State
  const [variantPickerProduct, setVariantPickerProduct] = useState(null);
  const [pickerColour, setPickerColour] = useState('');
  useEffect(() => {
    if (!variantPickerProduct) {
      setPickerColour('');
      return;
    }
    const cols = variantPickerProduct.colours || [];
    if (cols.length > 0) {
      const def = cols.find((c) => c.is_default && c.in_stock) || cols.find((c) => c.in_stock) || cols.find((c) => c.is_default) || cols[0];
      setPickerColour(def?.color_name || '');
    } else {
      const vars = variantPickerProduct.variants || [];
      const firstCol = vars.find((v) => v.color && Number(v.stock || 0) > 0)?.color || vars.find((v) => v.color)?.color || '';
      setPickerColour(firstCol);
    }
  }, [variantPickerProduct]);

  const openDesktopYoupiQr = async (overrideAmount = null) => {
    const targetAmount = overrideAmount != null && Number(overrideAmount) > 0 ? Number(overrideAmount) : Number(totals?.netPayable || 0);
    if ((!cart.length && !overrideAmount) || !targetAmount) {
      notify('error', 'Add items to cart before generating UPI QR');
      return;
    }
    if (!isOnline) {
      notify('error', 'Desktop POS is offline — enter UTR manually after customer scans static counter stand QR.');
      return;
    }
    setYoupiModal({ open: true, loading: true, session: null, error: '' });
    try {
      const r = await api.post('/youpi/pos/initiate', {
        amount: targetAmount,
        source: 'desktop_pos',
        method: 'UPI',
        customer_name: customer?.name || 'Walk-in Customer',
        customer_phone: customer?.phone || null,
      });
      const sess = r.data?.session || r.session;
      setYoupiModal({ open: true, loading: false, session: sess, error: '' });
      setYoupiCountdown(Number(sess?.timeRemainingSeconds || 300));
      setCfdForcedMode('upi_qr');
    } catch (err) {
      setYoupiModal({ open: true, loading: false, session: null, error: err?.response?.data?.message || err?.message || 'Failed to generate YouPI-PG QR' });
    }
  };

  useEffect(() => {
    if (!youpiModal.open || !youpiModal.session?.sessionId || youpiModal.session?.isTerminal) return;
    const poll = setInterval(async () => {
      try {
        const r = await api.get(`/youpi/sessions/${encodeURIComponent(youpiModal.session.sessionId)}/state`);
        const next = r.data || r;
        setYoupiModal((prev) => ({ ...prev, session: next }));
        setYoupiCountdown(Number(next.timeRemainingSeconds || 0));
        if (['RECONCILED', 'SUCCESS', 'OBSERVED_SUCCESS'].includes(next.status)) {
          const utr = next.observedUtr || next.customerUtr || next.orderRef;
          setUpiRef(utr);
          setUpiConfirmed(true);
          if (cfdSoundEnabled) playCfdChime('success');
          notify('success', `YouPI-PG payment detected! UTR: ${utr}`);
          setYoupiModal({ open: false, loading: false, session: null, error: '' });
        }
      } catch {}
    }, 2200);
    const tick = setInterval(() => setYoupiCountdown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [youpiModal.open, youpiModal.session?.sessionId, youpiModal.session?.isTerminal, cfdSoundEnabled]);

  const confirmDesktopYoupi = async () => {
    if (!youpiModal.session?.sessionId) {
      // Pure manual offline OK when no live session exists
      setUpiRef((prev) => prev.trim() || `MANUAL-${Date.now().toString(36).toUpperCase()}`);
      setUpiConfirmed(true);
      if (cfdSoundEnabled) playCfdChime('success');
      notify('success', 'Payment manually marked as collected (OK)!');
      return;
    }
    try {
      const r = await api.post(`/youpi/pos/${encodeURIComponent(youpiModal.session.sessionId)}/confirm-counter`, {
        decision: 'verified',
        utr: upiRef.trim() || null,
        note: 'Manual Payment OK confirmed at Desktop POS counter',
      });
      const sess = r.data?.session || r.session;
      setUpiRef(sess?.observedUtr || upiRef.trim() || sess?.orderRef || 'POS-UPI');
      setUpiConfirmed(true);
      if (cfdSoundEnabled) playCfdChime('success');
      setYoupiModal({ open: false, loading: false, session: null, error: '' });
      setCfdForcedMode('auto');
      notify('success', 'Payment collected (OK) — ready to complete bill!');
    } catch (err) {
      notify('error', err?.response?.data?.message || err?.message || 'Confirmation failed');
    }
  };

  // Discover connected HDMI / USB / DisplayLink monitors on mount & hot-plug
  useEffect(() => {
    const cd = window.posDesktop?.customerDisplay;
    if (!cd) return;
    let alive = true;
    const syncDisplays = async () => {
      try {
        const [list, st] = await Promise.all([cd.listDisplays(), cd.getStatus()]);
        if (!alive) return;
        setCfdDisplays(list || []);
        setCfdStatus(st || { open: false });
        const ext = (list || []).find((d) => !d.isPrimary) || list?.[0];
        if (ext && !cfdSelectedDisplayId) setCfdSelectedDisplayId(String(ext.id));
      } catch {}
    };
    syncDisplays();
    const u1 = cd.onDisplaysChanged?.((list) => {
      setCfdDisplays(list || []);
      notify('info', `Display layout changed — ${list?.length || 1} monitor(s) detected`);
    });
    const u2 = cd.onStatusChanged?.((st) => setCfdStatus(st || { open: false }));
    return () => { alive = false; u1?.(); u2?.(); };
  }, []);

  const launchCustomerDisplay = async (displayIdOverride = null) => {
    const targetId = displayIdOverride || cfdSelectedDisplayId || null;
    if (window.posDesktop?.customerDisplay?.open) {
      const st = await window.posDesktop.customerDisplay.open({ displayId: targetId });
      setCfdStatus(st || { open: true });
      notify('success', st?.open ? 'Customer Display opened on selected monitor!' : 'Could not open Customer Display');
    } else {
      window.open(`${window.location.origin}/?view=customer-display`, 'SRC_CUSTOMER_DISPLAY', 'width=1280,height=760');
      setCfdStatus({ open: true });
      notify('success', 'Customer Display window opened — drag to HDMI/USB monitor!');
    }
  };

  const closeCustomerDisplay = async () => {
    if (window.posDesktop?.customerDisplay?.close) {
      const st = await window.posDesktop.customerDisplay.close();
      setCfdStatus(st || { open: false });
    }
  };

  const pushStandQrToCfd = async () => {
    if (!isOnline) return notify('error', 'Need internet to load Counter Stand QR');
    try {
      const r = await api.get('/youpi/public-config');
      const payeeName = r.data?.payeeName || 'Shri Ram Clothings';
      setCfdStandQr({ payeeVpa: payeeName, qrSvg: youpiModal.session?.qrSvg || null });
      if (totals.netPayable > 0) {
        await openDesktopYoupiQr(totals.netPayable);
      } else {
        setCfdForcedMode('stand_qr');
        notify('info', 'Counter QR mode pushed to Customer Display');
      }
    } catch {
      notify('error', 'Could not load YouPI-PG config');
    }
  };

  // Keep POS cart items synchronized with live catalog stock & variant availability
  useEffect(() => {
    if (!Array.isArray(products) || !products.length) return;
    setCart((prev) => {
      if (!prev.length) return prev;
      let changed = false;
      const next = prev.map((item) => {
        const prod = products.find((p) => Number(p.id) === Number(item.product_id));
        if (!prod) return item;
        const freshVar = (prod.variants || []).find((v) => Number(v.id) === Number(item.variant_id));
        const freshAvailVars = (prod.variants || []).map((v) => ({
          id: v.id,
          size: v.size,
          color: v.color || prod.primary_colour || prod.primary_color || '',
          color_hex: v.color_hex || '',
          sku: v.sku || prod.sku,
          barcode: v.barcode || prod.barcode,
          image_url: v.image_url || prod.images?.[0] || '',
          stock: Number(v.stock || 0),
          is_available: v.is_available !== false,
          unit_price: resolveItemUnitPrice(prod, v),
        }));
        const nextMax = freshVar ? Number(freshVar.stock || 0) : item.max_stock;
        const nextPrice = item.is_price_overridden
          ? item.unit_price
          : (freshVar ? resolveItemUnitPrice(prod, freshVar) : item.unit_price);
        if (
          nextMax !== item.max_stock ||
          nextPrice !== item.unit_price ||
          freshAvailVars.length !== (item.available_variants || []).length
        ) {
          changed = true;
          return {
            ...item,
            max_stock: nextMax,
            unit_price: nextPrice,
            qty: nextMax > 0 ? Math.min(item.qty, nextMax) : item.qty,
            available_variants: freshAvailVars,
          };
        }
        return item;
      });
      return changed ? next : prev;
    });
  }, [products]);
  const [submitting, setSubmitting] = useState(false);
  const [lastSaleResult, setLastSaleResult] = useState(null);
  const [showHoldsModal, setShowHoldsModal] = useState(false);
  const [holdsList, setHoldsList] = useState([]);
  const [deliveryModalOpen, setDeliveryModalOpen] = useState(false);
  const [manualEmail, setManualEmail] = useState('');
  const [manualWhatsapp, setManualWhatsapp] = useState('');
  const [waSendMode, setWaSendMode] = useState(deviceInfo?.wa_mode || 'auto_fallback');
  const [waFallbackUrl, setWaFallbackUrl] = useState('');
  const [waStatusNote, setWaStatusNote] = useState('');
  const custSearchInputRef = useRef(null);
  const barcodeInputRef = useRef(null);
  const [manualBarcode, setManualBarcode] = useState('');

  // Extract category tabs cleanly from live catalog
  const categoryTabs = useMemo(() => {
    const set = new Set();
    for (const p of products) {
      if (p.category) set.add(p.category);
    }
    return ['All', ...Array.from(set)];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = (searchQuery || '').trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'All' && (p.category || '').toLowerCase() !== selectedCategory.toLowerCase()) {
        return false;
      }
      if (selectedSizeFilter) {
        const hasSize = (p.variants || []).some(
          (v) => String(v.size || '').trim().toLowerCase() === selectedSizeFilter.toLowerCase() && v.is_available !== false && Number(v.stock || 0) > 0
        );
        if (!hasSize) return false;
      }
      if (!q) return true;
      const inProduct =
        (p.title || '').toLowerCase().includes(q) ||
        (p.product_code || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q);
      if (inProduct) return true;
      return (p.variants || []).some(
        (v) =>
          (v.sku || '').toLowerCase().includes(q) ||
          (v.barcode || '').toLowerCase().includes(q) ||
          (v.color || '').toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategory, selectedSizeFilter, searchQuery]);

  // Totals calculation
  const totals = useMemo(() => {
    let rawSubtotal = 0;
    let lineDiscountTotal = 0;
    for (const item of cart) {
      const gross = Number(item.unit_price) * Number(item.qty);
      rawSubtotal += gross;
      lineDiscountTotal += Number(item.discount || 0);
    }
    const invDisc = empPrivilege
      ? (empPrivilegeCalc
          ? Number(empPrivilegeCalc.discount_amount || 0)
          : Number((rawSubtotal * (Number(empPrivilege.discount_percent || 20) / 100)).toFixed(2)))
      : Math.max(0, Number(invoiceDiscount || 0));
    const totalDiscount = empPrivilege
      ? Math.min(rawSubtotal, invDisc)
      : Math.min(rawSubtotal, lineDiscountTotal + invDisc);
    const netPayable = Math.max(0, Number((rawSubtotal - totalDiscount).toFixed(2)));
    // Non-GST POS: GST is always strictly 0
    const gstIncluded = 0;
    return {
      rawSubtotal: Number(rawSubtotal.toFixed(2)),
      totalDiscount: Number(totalDiscount.toFixed(2)),
      gstIncluded,
      netPayable,
    };
  }, [cart, invoiceDiscount, empPrivilege, empPrivilegeCalc]);

  // Real-time snapshot push to Customer Display (declared after `totals` to avoid TDZ)
  useEffect(() => {
    pushCfdState({
      cart,
      totals,
      customer,
      paymentMethod,
      splitPayments,
      products,
      employeeDiscount: empPrivilegeCalc?.applied ? empPrivilegeCalc : null,
      youpiSession: youpiModal.session ? { ...youpiModal.session, timeRemainingSeconds: youpiCountdown } : null,
      standQr: cfdStandQr,
      completedSale: cfdCompletedSale,
      touchEnabled: cfdTouchEnabled,
      forcedMode: cfdForcedMode,
      promoMessage: cfdPromoMessage,
      soundEnabled: cfdSoundEnabled,
      branding: {
        storeName: billingCounterMeta.storeName,
        counterLabel: billingCounterMeta.counterLabel,
        counterKey: billingCounterMeta.counterKey,
      },
    });
  }, [cart, totals, customer, paymentMethod, splitPayments, products, empPrivilegeCalc, youpiModal.session, youpiCountdown, cfdStandQr, cfdCompletedSale, cfdTouchEnabled, cfdForcedMode, cfdPromoMessage, cfdSoundEnabled, billingCounterMeta]);

  // Bidirectional touch action listener from Customer Facing Display
  useEffect(() => {
    const unsub = subscribeCfdCustomerActions((action) => {
      if (!action?.type) return;
      if (action.type === 'REQUEST_STATE') {
        pushCfdState({
          cart, totals, customer, paymentMethod, splitPayments, products,
          employeeDiscount: empPrivilegeCalc?.applied ? empPrivilegeCalc : null,
          youpiSession: youpiModal.session ? { ...youpiModal.session, timeRemainingSeconds: youpiCountdown } : null,
          standQr: cfdStandQr, completedSale: cfdCompletedSale,
          touchEnabled: cfdTouchEnabled, forcedMode: cfdForcedMode, promoMessage: cfdPromoMessage, soundEnabled: cfdSoundEnabled,
          branding: { storeName: billingCounterMeta.storeName, counterLabel: billingCounterMeta.counterLabel, counterKey: billingCounterMeta.counterKey },
        });
      } else if (action.type === 'ADD_TO_CART' && cfdTouchEnabled) {
        const prod = products.find((p) => Number(p.id) === Number(action.productId));
        if (!prod) return;
        const variant = (prod.variants || []).find((v) => Number(v.id) === Number(action.variantId)) || prod.variants?.[0];
        if (variant) {
          addVariantToCart(prod, variant);
          notify('info', `Customer added "${prod.title}" (${variant.size || 'STD'}) from Touch Display!`);
        }
      } else if (action.type === 'UPDATE_QTY' && cfdTouchEnabled) {
        setCart((prev) => prev.map((it) => {
          if (it.variant_id === action.key || it.product_id === action.key) {
            const nextQty = Math.max(0, Math.min(it.max_stock || 999, Number(it.qty || 1) + Number(action.delta || 0)));
            return { ...it, qty: nextQty };
          }
          return it;
        }).filter((it) => it.qty > 0));
      } else if (action.type === 'REMOVE_ITEM' && cfdTouchEnabled) {
        setCart((prev) => prev.filter((it) => it.variant_id !== action.key && it.product_id !== action.key));
      } else if (action.type === 'SELECT_PAYMENT') {
        if (['cash', 'upi', 'card', 'split'].includes(action.method)) {
          setPaymentMethod(action.method);
          notify('info', `Customer selected ${action.method.toUpperCase()} on Display`);
          if (action.method === 'upi' && totals.netPayable > 0 && !youpiModal.open) {
            openDesktopYoupiQr(totals.netPayable);
          }
        }
      } else if (action.type === 'PAYMENT_DONE' && action.sessionId) {
        api.post(`/youpi/sessions/${encodeURIComponent(action.sessionId)}/payment-done`)
          .then((r) => {
            const s = r.data || r;
            setYoupiModal((prev) => ({ ...prev, session: s }));
            notify('info', 'Customer tapped "I Have Paid" — checking bank observer...');
          }).catch(() => {});
      } else if (action.type === 'SUBMIT_UTR' && action.sessionId && action.utr) {
        setUpiRef(action.utr);
        api.post(`/youpi/sessions/${encodeURIComponent(action.sessionId)}/submit-utr`, { utr: action.utr })
          .then((r) => {
            const s = r.data || r;
            setYoupiModal((prev) => ({ ...prev, session: s }));
            notify('info', `Customer submitted UTR: ${action.utr} — please verify & click Payment OK`);
          }).catch(() => {});
      } else if (action.type === 'CALL_STAFF') {
        if (cfdSoundEnabled) playCfdChime('alert');
        notify('info', `Customer "${action.customerName || 'Guest'}" requested assistance on Display!`);
      } else if (action.type === 'CANCEL_PAYMENT') {
        const sid = action.sessionId || youpiModal.session?.sessionId;
        if (sid && isOnline) {
          api.post(`/youpi/sessions/${encodeURIComponent(sid)}/cancel`).catch(() => {});
        }
        setYoupiModal({ open: false, loading: false, session: null, error: '' });
        setYoupiCountdown(0);
        setCfdForcedMode('auto');
        notify('info', 'Customer cancelled payment on Display — returned to bag');
      } else if (action.type === 'CANCEL_ORDER') {
        const sid = action.sessionId || youpiModal.session?.sessionId;
        if (sid && isOnline) {
          api.post(`/youpi/sessions/${encodeURIComponent(sid)}/cancel`).catch(() => {});
        }
        setYoupiModal({ open: false, loading: false, session: null, error: '' });
        setYoupiCountdown(0);
        setCart([]);
        setCustomer({ name: 'Walk-in Customer', phone: '', email: '', id: null, is_walkin: true });
        setPaymentMethod('cash');
        setCfdCompletedSale(null);
        setCfdForcedMode('auto');
        notify('info', 'Customer cleared order & returned to main Display');
      } else if (action.type === 'REGENERATE_UPI') {
        const prevSid = youpiModal.session?.sessionId;
        if (prevSid && isOnline) {
          api.post(`/youpi/sessions/${encodeURIComponent(prevSid)}/cancel`).catch(() => {});
        }
        const amt = Number(action.amount) > 0 ? Number(action.amount) : totals.netPayable;
        if (amt > 0) openDesktopYoupiQr(amt);
      } else if (action.type === 'RESET_THANK_YOU') {
        setCfdCompletedSale(null);
        setCfdForcedMode('auto');
      }
    });
    return unsub;
  }, [cart, totals, customer, paymentMethod, splitPayments, products, cfdTouchEnabled, cfdForcedMode, cfdPromoMessage, cfdSoundEnabled, youpiModal.open, youpiModal.session, youpiCountdown, cfdStandQr, cfdCompletedSale, empPrivilegeCalc, billingCounterMeta]);

  // Keyboard-wedge barcode scanner listener + unified billing shortcuts
  useEffect(() => {
    let buffer = '';
    let lastTime = 0;

    const handleKeyDown = async (e) => {
      const activeTag = document.activeElement?.tagName;
      const isInput = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';

      if (e.key === 'F2') {
        e.preventDefault();
        barcodeInputRef.current?.focus();
        return;
      }
      if (e.key === 'F3') {
        e.preventDefault();
        custSearchInputRef.current?.focus();
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        handleHoldBill();
        return;
      }
      if (e.key === 'F7') {
        e.preventDefault();
        setPaymentMethod('cash');
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        setPaymentMethod('upi');
        if (cart.length && totals.netPayable > 0) openDesktopYoupiQr(totals.netPayable);
        return;
      }
      if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        openHoldsDrawer();
        return;
      }
      if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        setCfdDockOpen((o) => !o);
        return;
      }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setCart([]);
        setInvoiceDiscount(0);
        notify('info', 'Cart cleared');
        return;
      }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'u') {
        e.preventDefault();
        confirmDesktopYoupi();
        return;
      }
      if (e.altKey && e.key === '1') { e.preventDefault(); setPaymentMethod('cash'); return; }
      if (e.altKey && e.key === '2') { e.preventDefault(); setPaymentMethod('upi'); return; }
      if (e.altKey && e.key === '3') { e.preventDefault(); setPaymentMethod('card'); return; }
      if (e.altKey && e.key === '4') { e.preventDefault(); setPaymentMethod('bank_transfer'); return; }
      if (e.altKey && e.key === '5') { e.preventDefault(); setPaymentMethod('split'); return; }
      if (e.key === 'F9' || (e.ctrlKey && e.key === 'Enter')) {
        e.preventDefault();
        handleCompleteSale();
        return;
      }
      if (e.key === 'F10' || (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'p')) {
        e.preventDefault();
        handlePrintLastOrCurrent();
        return;
      }
      if (e.key === 'Escape') {
        setVariantPickerProduct(null);
        setShowAddCustomer(false);
        setCustHistoryModal(null);
        setShowHoldsModal(false);
        setDeliveryModalOpen(false);
        setCfdDockOpen(false);
        return;
      }

      if (isInput) return;

      const now = Date.now();
      if (now - lastTime > 80) buffer = '';
      lastTime = now;

      if (e.key === 'Enter' && buffer.length >= 4) {
        const scanned = buffer.trim();
        buffer = '';
        await lookupAndAddBarcode(scanned);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  useEffect(() => {
    if (barcodeTrigger > 0) {
      barcodeInputRef.current?.focus();
    }
  }, [barcodeTrigger]);

  // Lookup barcode/SKU against local catalog first, then central API
  const lookupAndAddBarcode = async (code) => {
    const clean = String(code || '').trim();
    if (!clean) return;
    const lc = clean.toLowerCase();

    for (const p of products) {
      for (const v of p.variants || []) {
        if ((v.barcode || '').toLowerCase() === lc || (v.sku || '').toLowerCase() === lc) {
          addVariantToCart(p, v);
          notify('success', `Scanned ${p.title} (${v.size})`);
          return;
        }
      }
      if ((p.barcode || '').toLowerCase() === lc || (p.sku || '').toLowerCase() === lc) {
        const available = (p.variants || []).filter((v) => Number(v.stock || 0) > 0 && v.is_available !== false);
        if (available.length === 1) {
          addVariantToCart(p, available[0]);
          notify('success', `Scanned ${p.title} (${available[0].size})`);
        } else {
          setVariantPickerProduct(p);
        }
        return;
      }
    }

    if (isOnline) {
      try {
        const res = await api.get(`/pos/lookup/${encodeURIComponent(clean)}`);
        if (res.data?.variant) {
          addVariantToCart(res.data.product, res.data.variant);
          notify('success', `Scanned ${res.data.product.title} (${res.data.variant.size})`);
          return;
        }
        if (res.data?.product) {
          setVariantPickerProduct(res.data.product);
          return;
        }
      } catch (_) {}
      if (
        clean.toUpperCase().startsWith('SRC-ID-') ||
        clean.toUpperCase().startsWith('SRCL-') ||
        clean.toLowerCase().includes('/verify/') ||
        /^[a-f0-9]{20,}$/i.test(clean)
      ) {
        notify('info', `ID Card code "${clean}" detected — opening Employee Privilege Verification.`);
        setEmpVerifyModalOpen(true);
        return;
      }
    }
    notify('error', `No product or variant found for code "${clean}"`);
  };

  const addVariantToCart = (product, variant) => {
    const availableStock = Number(variant.stock || 0);
    if (availableStock <= 0 || variant.is_available === false) {
      notify('error', `${product.title} (${variant.size}) is out of stock.`);
      return;
    }
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.variant_id === variant.id);
      if (idx >= 0) {
        const nextQty = prev[idx].qty + 1;
        if (nextQty > availableStock) {
          notify('error', `Only ${availableStock} unit(s) available for size ${variant.size}.`);
          return prev;
        }
        const clone = [...prev];
        clone[idx] = { ...clone[idx], qty: nextQty };
        return clone;
      }
      const chosenColour = variant.color || product.primary_colour || product.primary_color || '';
      const colourImgs = chosenColour && product.images_by_color?.[chosenColour]?.length
        ? product.images_by_color[chosenColour]
        : [];
      const itemImg = variant.image_url || colourImgs[0]?.image_url || colourImgs[0] || product.images?.[0] || product.thumbnail_url || product.primary_image || '';
      return [
        ...prev,
        {
          product_id: product.id,
          variant_id: variant.id,
          title: product.title,
          size: variant.size,
          color: chosenColour,
          color_hex: variant.color_hex || '',
          sku: variant.sku || product.sku,
          barcode: variant.barcode || product.barcode,
          image_url: itemImg,
          unit_price: resolveItemUnitPrice(product, variant),
          qty: 1,
          discount: 0,
          max_stock: availableStock,
          available_variants: (product.variants || []).map((v) => ({
            id: v.id,
            size: v.size,
            color: v.color || product.primary_colour || product.primary_color || '',
            color_hex: v.color_hex || '',
            sku: v.sku || product.sku,
            barcode: v.barcode || product.barcode,
            image_url: v.image_url || product.images_by_color?.[v.color]?.[0]?.image_url || product.images?.[0] || '',
            stock: Number(v.stock || 0),
            is_available: v.is_available !== false,
            unit_price: resolveItemUnitPrice(product, v),
          })),
        },
      ];
    });
    setVariantPickerProduct(null);
  };

  const changeCartItemVariant = (currentVariantId, nextVariantId) => {
    const nextIdNum = Number(nextVariantId);
    if (nextIdNum === Number(currentVariantId)) return;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.variant_id === currentVariantId);
      if (idx < 0) return prev;
      const item = prev[idx];
      const nextVar = (item.available_variants || []).find((v) => Number(v.id) === nextIdNum);
      if (!nextVar || nextVar.stock <= 0 || nextVar.is_available === false) {
        notify('error', `Selected size is currently out of stock.`);
        return prev;
      }
      const existingTarget = prev.findIndex((c) => Number(c.variant_id) === nextIdNum);
      if (existingTarget >= 0 && existingTarget !== idx) {
        const mergedQty = Math.min(nextVar.stock, prev[existingTarget].qty + item.qty);
        return prev
          .map((c, i) => (i === existingTarget ? { ...c, qty: mergedQty } : c))
          .filter((_, i) => i !== idx);
      }
      const clampedQty = Math.min(item.qty, nextVar.stock);
      return prev.map((c, i) =>
        i === idx
          ? {
              ...c,
              variant_id: nextVar.id,
              size: nextVar.size,
              color: nextVar.color || c.color,
              color_hex: nextVar.color_hex || c.color_hex || '',
              sku: nextVar.sku || c.sku,
              barcode: nextVar.barcode || c.barcode,
              image_url: nextVar.image_url || c.image_url,
              unit_price: nextVar.unit_price,
              qty: clampedQty,
              max_stock: nextVar.stock,
              discount: Math.min(Number(c.discount || 0), nextVar.unit_price * clampedQty),
            }
          : c
      );
    });
  };

  const handleProductTileClick = (product) => {
    const variants = product.variants || [];
    if (variants.length === 1 && Number(variants[0].stock || 0) > 0 && variants[0].is_available !== false) {
      addVariantToCart(product, variants[0]);
      return;
    }
    setVariantPickerProduct(product);
  };

  const updateCartQty = (variantId, delta) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.variant_id !== variantId) return c;
          const next = c.qty + delta;
          if (next <= 0) return null;
          if (next > c.max_stock) {
            notify('error', `Max available stock for ${c.title} (${c.size}) is ${c.max_stock}.`);
            return c;
          }
          return { ...c, qty: next, discount: Math.min(Number(c.discount || 0), Number(c.unit_price || 0) * next) };
        })
        .filter(Boolean)
    );
  };

  const updateCartDiscount = (variantId, value) => {
    const disc = Math.max(0, Number(value || 0));
    setCart((prev) =>
      prev.map((c) => (c.variant_id === variantId ? { ...c, discount: Math.min(disc, c.unit_price * c.qty) } : c))
    );
  };

  const updateCartUnitPrice = (variantId, value) => {
    if (value === '' || value === null || value === undefined) return;
    const parsed = Math.max(0, Number(value));
    if (!Number.isFinite(parsed)) return;
    setCart((prev) =>
      prev.map((c) =>
        c.variant_id === variantId
          ? {
              ...c,
              unit_price: parsed,
              is_price_overridden: true,
              discount: Math.min(Number(c.discount || 0), parsed * c.qty),
            }
          : c
      )
    );
  };

  const searchCustomersLive = async (q) => {
    setCustSearchQ(q);
    if (!q.trim() || !isOnline) {
      setCustSuggestions([]);
      return;
    }
    try {
      const res = await api.get('/pos/customers', { params: { q: q.trim() } });
      setCustSuggestions(res.data?.customers || []);
    } catch (_) {
      setCustSuggestions([]);
    }
  };

  const handleCreateCustomer = async (e) => {
    e.preventDefault();
    if (!newCustForm.name.trim()) return;
    if (!isOnline) {
      setCustomer({
        id: null,
        name: newCustForm.name.trim(),
        phone: newCustForm.phone.trim(),
        email: newCustForm.email.trim(),
        is_walkin: false,
      });
      setShowAddCustomer(false);
      setNewCustForm({ name: '', phone: '', email: '' });
      notify('info', 'Customer attached to offline bill (will register on sync).');
      return;
    }
    try {
      const res = await api.post('/pos/customers', newCustForm);
      const saved = res.data?.customer;
      setCustomer({
        id: saved.id,
        name: saved.name,
        phone: saved.phone || '',
        email: saved.email || '',
        is_walkin: false,
      });
      setShowAddCustomer(false);
      setNewCustForm({ name: '', phone: '', email: '' });
      notify('success', `Customer "${saved.name}" saved to central database.`);
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to save customer');
    }
  };

  const handleViewCustomerHistory = async () => {
    if (!customer.id && !customer.phone) {
      notify('info', 'Select a registered customer first to view history.');
      return;
    }
    if (!isOnline) {
      notify('error', 'Customer purchase history requires online connection.');
      return;
    }
    try {
      const idOrPhone = customer.id || customer.phone;
      const res = await api.get(`/pos/customers/${encodeURIComponent(idOrPhone)}/history`);
      setCustHistoryModal(res.data);
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Could not load customer history.');
    }
  };

  const handleHoldBill = async () => {
    if (!cart.length) {
      notify('error', 'Cart is empty.');
      return;
    }
    if (!isOnline) {
      notify('error', 'Hold Bill syncs to server and requires an active connection.');
      return;
    }
    try {
      const res = await api.post('/erp/pos/hold', {
        customer_name: customer.name,
        customer_phone: customer.phone,
        items: cart,
        discount: totals.totalDiscount,
        notes: 'Held from Desktop POS',
      });
      setCart([]);
      setInvoiceDiscount(0);
      notify('success', `Bill placed on hold (${res.data?.hold?.hold_code || 'HOLD'}).`);
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to hold bill');
    }
  };

  const openHoldsDrawer = async () => {
    if (!isOnline) return notify('error', 'Requires online connection.');
    try {
      const res = await api.get('/erp/pos/holds');
      setHoldsList(res.data?.holds || []);
      setShowHoldsModal(true);
    } catch (err) {
      notify('error', 'Could not load held bills.');
    }
  };

  const resumeHeldBill = async (holdCode) => {
    try {
      const res = await api.post(`/erp/pos/holds/${encodeURIComponent(holdCode)}/resume`);
      const h = res.data?.hold;
      const items = typeof h.items === 'string' ? JSON.parse(h.items) : h.items || [];
      setCart(items);
      if (h.customer_name) {
        setCustomer({ id: null, name: h.customer_name, phone: h.customer_phone || '', email: '', is_walkin: false });
      }
      setShowHoldsModal(false);
      notify('success', `Resumed held bill ${holdCode}`);
    } catch (err) {
      notify('error', 'Failed to resume held bill');
    }
  };

  const validatePayment = () => {
    if (totals.netPayable <= 0) return { ok: false, message: 'Cart total must be greater than zero.' };
    if (paymentMethod === 'cash') {
      const recv = cashReceived === '' ? totals.netPayable : Number(cashReceived);
      if (recv < totals.netPayable) {
        return { ok: false, message: `Cash received (${formatINR(recv)}) is less than payable ${formatINR(totals.netPayable)}.` };
      }
      return {
        ok: true,
        payment_reference: 'CASH',
        cash_received: recv,
        change_returned: Number((recv - totals.netPayable).toFixed(2)),
      };
    }
    if (paymentMethod === 'upi') {
      if (!upiConfirmed || !upiRef.trim()) {
        return {
          ok: false,
          message: 'UPI payments cannot auto-complete without entering the UPI Transaction ID / UTR and confirming payment receipt.',
        };
      }
      return { ok: true, upi_confirmed: true, payment_reference: upiRef.trim() };
    }
    if (paymentMethod === 'card') {
      if (!cardRef.trim()) return { ok: false, message: 'Please enter Card Auth Code / Last 4 digits reference.' };
      return { ok: true, payment_reference: cardRef.trim() };
    }
    if (paymentMethod === 'bank_transfer') {
      if (!bankRef.trim()) return { ok: false, message: 'Please enter Bank Transfer NEFT/IMPS Reference.' };
      return { ok: true, payment_reference: bankRef.trim() };
    }
    if (paymentMethod === 'split') {
      const normalized = splitPayments
        .map((s) => ({ method: s.method, amount: Number(s.amount || 0), reference: s.reference || '' }))
        .filter((s) => s.amount > 0);
      const sum = normalized.reduce((acc, s) => acc + s.amount, 0);
      if (Math.abs(sum - totals.netPayable) > 0.5) {
        return {
          ok: false,
          message: `Split payments sum (${formatINR(sum)}) must equal total payable (${formatINR(totals.netPayable)}).`,
        };
      }
      const hasUnconfirmedUpi = normalized.some((s) => s.method === 'upi' && !s.reference.trim());
      if (hasUnconfirmedUpi) {
        return { ok: false, message: 'Please enter the UPI Reference ID for the UPI split portion.' };
      }
      return { ok: true, split_payments: normalized, upi_confirmed: true, payment_reference: 'SPLIT' };
    }
    return { ok: true };
  };

  const handleCompleteSale = async (opts = {}) => {
    if (submitting) return;
    if (!cart.length) return notify('error', 'Add at least one item to the cart.');
    if (empPrivilege && !isOnline) {
      return notify('error', 'Employee Privilege verification requires a live internet connection.');
    }
    const payCheck = validatePayment();
    if (!payCheck.ok) return notify('error', payCheck.message);

    const idempotencyKey = generateUuid();
    const payload = {
      idempotency_key: idempotencyKey,
      items: cart.map((c) => ({
        product_id: c.product_id,
        variant_id: c.variant_id,
        title: c.title,
        size: c.size,
        sku: c.sku,
        qty: c.qty,
        unit_price: c.unit_price,
        discount: c.discount,
      })),
      customer: {
        id: customer.id || undefined,
        name: customer.name || 'Walk-in Customer',
        phone: customer.phone || undefined,
        email: customer.email || undefined,
      },
      payment_method: paymentMethod,
      payment_reference: payCheck.payment_reference,
      upi_confirmed: payCheck.upi_confirmed,
      cash_received: payCheck.cash_received,
      change_returned: payCheck.change_returned,
      split_payments: payCheck.split_payments,
      discount: Number(invoiceDiscount || 0),
      expected_total: totals.netPayable,
      tax_rate: gstRate,
      store_id: billingCounterMeta.storeId || undefined,
      counter_id: billingCounterMeta.counterId || undefined,
      store_name: billingCounterMeta.storeName,
      counter_name: billingCounterMeta.counterLabel,
      counter_billing_address: billingCounterMeta.address,
      device_fingerprint: deviceFingerprint,
      employee_verification: empPrivilege
        ? {
            employee_id: empPrivilege.employee.id,
            card_id: empPrivilege.card?.id || null,
            verification_method: empPrivilege.verification_method,
            verification_ref: empPrivilege.verification_ref,
            cashier_confirmed_identity: Boolean(empPrivilege.cashier_confirmed_identity),
          }
        : undefined,
      send_email: opts.send_email ?? Boolean(customer.email && settings?.auto_email_invoice !== false),
      send_whatsapp: opts.send_whatsapp ?? Boolean(customer.phone && (deviceInfo?.wa_auto_send_invoice || settings?.auto_whatsapp_invoice === true)),
      whatsapp_mode: waSendMode,
    };

    let useLocalWaAfterCheckout = false;
    if (payload.send_whatsapp && hasLocalDeviceWhatsapp() && waSendMode !== 'system_default') {
      const localSt = await window.posDesktop.whatsapp.getStatus().catch(() => null);
      if (localSt?.status === 'connected') {
        useLocalWaAfterCheckout = true;
        payload.send_whatsapp = false; // Will send directly from persistent on-device PC socket below
      }
    }

    if (!isOnline) {
      const queued = await enqueueOfflineTransaction(payload);
      setCfdCompletedSale({
        total: totals.netPayable,
        payment_method: paymentMethod,
        bill_no: queued?.local_id || 'OFFLINE-QUEUED',
        utr: upiRef || cardRef || bankRef || '',
      });
      setCfdForcedMode('auto');
      setCart([]);
      setInvoiceDiscount(0);
      setEmpPrivilege(null);
      setEmpPrivilegeCalc(null);
      setCashReceived('');
      setUpiRef('');
      setUpiConfirmed(false);
      notify('info', `Offline mode: Sale queued securely (${queued.local_id.slice(0, 8)}). Will sync automatically on reconnect.`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/pos/checkout', payload);
      const result = res.data;

      if (useLocalWaAfterCheckout && result?.order?.order_id && customer.phone) {
        try {
          const waRes = await sendUnifiedInvoiceWhatsapp({
            orderId: result.order.order_id,
            phone: customer.phone,
            whatsappMode: waSendMode,
          });
          result.comm_status = {
            ...(result.comm_status || {}),
            whatsapp: true,
            whatsapp_mode_used: waRes.mode_used || 'device_own',
            whatsapp_sender_phone: waRes.sender_phone || null,
            wa_me_url: waRes.wa_me_url || result.comm_status?.wa_me_url || null,
          };
          setWaStatusNote(waRes.message || 'WhatsApp PDF delivered from this POS device.');
        } catch (waErr) {
          setWaStatusNote(`WhatsApp Error: ${waErr.message}`);
          if (waErr.wa_me_url) setWaFallbackUrl(waErr.wa_me_url);
        }
      }

      setLastSaleResult(result);

      if (paymentMethod === 'cash' && settings?.auto_open_drawer && window.posDesktop) {
        window.posDesktop.kickCashDrawer({ deviceName: settings.thermal_printer || '' });
      }
      if (settings?.auto_print && window.posDesktop) {
        const html = buildThermalReceiptHtml({
          sale: result.sale,
          order: result.order,
          items: result.items,
          settings,
          deviceInfo,
          cashierName: user?.name,
        });
        window.posDesktop.printHtml({
          html,
          deviceName: settings.thermal_printer || '',
          silent: true,
          copies: settings.print_copies || 1,
          pageType: settings.receipt_width === '58mm' ? 'thermal58' : 'thermal80',
        });
      }

      setCfdCompletedSale({
        total: result.order?.total || totals.netPayable,
        payment_method: paymentMethod,
        bill_no: result.order?.invoice_number || result.sale?.bill_no,
        utr: upiRef || cardRef || bankRef || '',
      });
      setCfdForcedMode('auto');
      setCart([]);
      setInvoiceDiscount(0);
      setEmpPrivilege(null);
      setEmpPrivilegeCalc(null);
      setCashReceived('');
      setUpiRef('');
      setUpiConfirmed(false);
      setCardRef('');
      setBankRef('');
      notify('success', `Sale Completed! Invoice #${result.order?.invoice_number || result.sale?.bill_no}`);
      onSaleCompleted && onSaleCompleted(result);
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to complete POS transaction.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintLastOrCurrent = async () => {
    const target = lastSaleResult;
    if (!target && !cart.length) {
      return notify('info', 'Add items or complete a sale to print an invoice.');
    }
    const html = target
      ? buildThermalReceiptHtml({
          sale: target.sale,
          order: target.order,
          items: target.items,
          settings,
          deviceInfo,
          cashierName: user?.name,
        })
      : buildThermalReceiptHtml({
          sale: {
            bill_no: 'PROFORMA-DRAFT',
            customer_name: customer.name,
            customer_phone: customer.phone,
            store_name: billingCounterMeta.storeName,
            counter_name: billingCounterMeta.counterLabel,
            billing_counter_address: billingCounterMeta.address,
            subtotal: totals.rawSubtotal,
            discount_amount: totals.totalDiscount,
            discount_type: empPrivilege ? 'employee_privilege' : null,
            employee_benefit_code: empPrivilege?.employee?.employee_code || null,
            employee_discount_percent: empPrivilege?.discount_percent || null,
            tax_amount: totals.gstIncluded,
            total: totals.netPayable,
            payment_method: paymentMethod,
          },
          items: cart,
          settings,
          deviceInfo,
          cashierName: user?.name,
        });

    if (window.posDesktop) {
      await window.posDesktop.previewHtml({ html, pageType: 'thermal80' });
    }
  };

  const handleOpenCentralPdf = async (orderId) => {
    try {
      const res = await api.get(`/pos/invoices/${encodeURIComponent(orderId)}/pdf`, { responseType: 'arraybuffer' });
      const bytes = new Uint8Array(res.data);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
      const base64 = btoa(binary);
      if (window.posDesktop) {
        await window.posDesktop.openPdfBase64({ base64, filename: `Invoice-${orderId}.pdf` });
      }
    } catch (err) {
      // Fallback HTML A4 print if desktop sandboxed
      if (lastSaleResult && window.posDesktop) {
        await window.posDesktop.previewHtml({
          html: buildA4FallbackHtml({ ...lastSaleResult, settings, cashierName: user?.name }),
          pageType: 'a4',
        });
      } else {
        notify('error', 'Failed to open central PDF invoice.');
      }
    }
  };

  const handleSendInvoiceEmail = async () => {
    if (!lastSaleResult?.order?.order_id) {
      return notify('info', 'Complete a sale first, or open Delivery options.');
    }
    const targetEmail = (manualEmail || customer.email || lastSaleResult.order.email || '').trim();
    if (!targetEmail) {
      setDeliveryModalOpen(true);
      return;
    }
    try {
      await api.post(`/pos/invoices/${encodeURIComponent(lastSaleResult.order.order_id)}/email`, { email: targetEmail });
      notify('success', `Invoice emailed via Shri Ram Clothings central mailer to ${targetEmail}.`);
      setDeliveryModalOpen(false);
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to send email.');
    }
  };

  const handleSendInvoiceWhatsapp = async () => {
    if (!lastSaleResult?.order?.order_id) {
      return notify('info', 'Complete the sale first to dispatch WhatsApp invoice.');
    }
    const targetPhone = (manualWhatsapp || customer.phone || lastSaleResult.order.mobile || '').trim();
    if (!targetPhone) {
      setDeliveryModalOpen(true);
      return;
    }
    setWaStatusNote('');
    setWaFallbackUrl('');
    try {
      const data = await sendUnifiedInvoiceWhatsapp({
        orderId: lastSaleResult.order.order_id,
        phone: targetPhone,
        whatsappMode: waSendMode,
      });
      const okMsg = data?.message || `WhatsApp invoice PDF sent to ${targetPhone}.`;
      setWaStatusNote(okMsg);
      if (data?.wa_me_url) setWaFallbackUrl(data.wa_me_url);
      setLastSaleResult((prev) => prev ? {
        ...prev,
        comm_status: {
          ...(prev.comm_status || {}),
          whatsapp: true,
          whatsapp_mode_used: data?.mode_used || prev.comm_status?.whatsapp_mode_used,
          whatsapp_sender_phone: data?.sender_phone || prev.comm_status?.whatsapp_sender_phone,
        },
      } : prev);
      notify('success', okMsg);
      setDeliveryModalOpen(false);
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'WhatsApp dispatch failed.';
      setWaStatusNote(`Error: ${msg}`);
      const waMe = err?.response?.data?.wa_me_url || err?.wa_me_url;
      if (waMe) setWaFallbackUrl(waMe);
      notify('error', msg);
      setDeliveryModalOpen(true);
    }
  };

  const cashChangeDue = Math.max(0, Number(cashReceived || 0) - totals.netPayable);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%', minHeight: 0, overflow: 'hidden' }}>
      {/* Clean Compact Billing Strip (full analytics live in dedicated Sales Dashboard F6) */}
      <div
        className="card"
        style={{
          padding: '7px 12px',
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          background: 'linear-gradient(135deg, #131519 0%, #1d2028 100%)',
          color: '#FFFFFF',
          border: '1px solid rgba(228,187,113,0.28)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', fontSize: 12.5 }}>
          <span style={{ fontWeight: 800, color: '#E4BB71', letterSpacing: '0.06em', textTransform: 'uppercase', fontSize: 11.5 }}>
            Billing Counter
          </span>
          <span style={{ color: '#D1D5DB' }}>
            Today: <strong style={{ color: '#FFFFFF' }}>{formatINR(dashboardKpis?.today_total_sales || 0)}</strong>
          </span>
          <span style={{ color: '#D1D5DB' }}>
            Bills: <strong style={{ color: '#FFFFFF' }}>{dashboardKpis?.pos_transactions ?? 0}</strong>
          </span>
          <span style={{ color: '#D1D5DB' }}>
            Cart: <strong style={{ color: '#E4BB71' }}>{cart.reduce((s, c) => s + Number(c.qty || 1), 0)} item(s)</strong>
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => onNavigate?.('sales_dashboard')}
            style={{ height: 28, padding: '0 10px', borderRadius: 7, border: '1px solid rgba(228,187,113,0.4)', background: 'rgba(228,187,113,0.12)', color: '#E4BB71', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <ShoppingBag size={12} /> Dashboard (F6)
          </button>
          <button
            type="button"
            onClick={() => setCfdDockOpen((o) => !o)}
            style={{ height: 28, padding: '0 10px', borderRadius: 7, border: `1px solid ${cfdStatus.open ? '#22c55e' : 'rgba(255,255,255,0.2)'}`, background: cfdStatus.open ? 'rgba(22,163,74,0.22)' : 'rgba(255,255,255,0.08)', color: cfdStatus.open ? '#86efac' : '#FFFFFF', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <Monitor size={12} /> {cfdStatus.open ? 'Display ON' : '2nd Display (Ctrl+D)'}
          </button>
          <button
            type="button"
            onClick={openHoldsDrawer}
            style={{ height: 28, padding: '0 10px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.07)', color: '#E5E7EB', fontSize: 11.5, fontWeight: 600, cursor: 'pointer' }}
          >
            Held Bills (Ctrl+B)
          </button>
        </div>
      </div>

      {/* Middle Split Area: Catalog (Left ~58%) & Current Cart (Right ~42%) */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.38fr 1fr', gap: 14, flex: 1, minHeight: 0 }}>
        {/* LEFT PANEL: Category Pills + Barcode/Size Filters + Luxury Product Grid */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flex: 1, alignItems: 'center' }}>
              {categoryTabs.map((cat) => {
                const isActive = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    style={{
                      padding: '6px 15px',
                      fontSize: 12,
                      fontWeight: 600,
                      borderRadius: 999,
                      cursor: 'pointer',
                      border: isActive ? '1px solid #111317' : '1px solid var(--border-color)',
                      background: isActive ? '#111317' : 'var(--bg-card)',
                      color: isActive ? '#FFFFFF' : 'var(--text-primary)',
                      boxShadow: isActive ? '0 2px 6px rgba(17,19,23,0.16)' : 'none',
                      transition: 'all 0.14s ease',
                    }}
                  >
                    {cat}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('All');
                  setSelectedSizeFilter('');
                }}
                style={{
                  padding: '6px 12px',
                  fontSize: 12,
                  fontWeight: 600,
                  borderRadius: 999,
                  border: '1px solid transparent',
                  background: 'transparent',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                View All <ArrowRight size={13} />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                lookupAndAddBarcode(manualBarcode);
                setManualBarcode('');
              }}
              style={{ display: 'flex', gap: 6, alignItems: 'center', width: 195 }}
            >
              <div style={{ position: 'relative', flex: 1 }}>
                <Barcode size={14} style={{ position: 'absolute', left: 9, top: 9, color: '#6B7280' }} />
                <input
                  ref={barcodeInputRef}
                  className="input"
                  style={{ paddingLeft: 30, fontSize: 12, height: 32, borderRadius: 999 }}
                  placeholder="Scan Barcode (F2)"
                  value={manualBarcode}
                  onChange={(e) => setManualBarcode(e.target.value)}
                />
              </div>
            </form>
            <select
              className="select"
              style={{ width: 96, height: 32, padding: '4px 10px', fontSize: 12, borderRadius: 999 }}
              value={selectedSizeFilter}
              onChange={(e) => setSelectedSizeFilter(e.target.value)}
            >
              <option value="">All Sizes</option>
              {['XS', 'S', 'M', 'L', 'XL', 'XXL', '28', '30', '32', '34', '36', '38', '40'].map((sz) => (
                <option key={sz} value={sz}>
                  Size {sz}
                </option>
              ))}
            </select>
          </div>

          {/* 5-Col Product Grid */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(144px, 1fr))',
              gap: 10,
              alignContent: 'start',
              paddingRight: 4,
              paddingBottom: 4,
            }}
          >
            {filteredProducts.map((p) => {
              const stock = Number(p.total_stock || 0);
              const imgUrl = resolveImageUrl(p.images?.[0] || p.thumbnail_url || p.primary_image);
              const displayPrice = resolveItemUnitPrice(p);
              return (
                <div
                  key={p.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleProductTileClick(p)}
                  onKeyDown={(e) => e.key === 'Enter' && handleProductTileClick(p)}
                  className="pos-product-card"
                  style={{ opacity: stock <= 0 ? 0.58 : 1 }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setVariantPickerProduct(p);
                    }}
                    title="Inspect Sizes & Stock"
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      zIndex: 2,
                      width: 24,
                      height: 24,
                      borderRadius: 999,
                      border: '1px solid var(--border-color)',
                      background: 'rgba(255,255,255,0.92)',
                      color: '#6B7280',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                    }}
                  >
                    <Heart size={12} />
                  </button>
                  <div
                    style={{
                      width: '100%',
                      aspectRatio: '1 / 1',
                      background: '#F9FAFB',
                      borderRadius: 9,
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <img
                      src={imgUrl}
                      alt={p.title}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      onError={(e) => {
                        e.currentTarget.src = './logo.png';
                      }}
                    />
                  </div>
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: 'var(--text-primary)',
                      lineHeight: 1.25,
                      height: 31,
                      overflow: 'hidden',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                    }}
                  >
                    {p.title}
                  </div>
                  {(p.colour_swatches?.length > 0 || p.colours?.length > 0) && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2 }}>
                      {(p.colour_swatches || p.colours || []).slice(0, 5).map((sw) => (
                        <span
                          key={sw.color_name}
                          title={sw.color_name}
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            background: sw.color_hex || '#111827',
                            border: '1px solid rgba(0,0,0,0.2)',
                          }}
                        />
                      ))}
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 'auto' }}>
                    <div>
                      <div style={{ fontSize: 14.5, fontWeight: 800, color: 'var(--text-primary)' }}>{formatINR(displayPrice)}</div>
                      <div
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          marginTop: 1,
                          color: stock <= 0 ? '#DC2626' : stock <= 5 ? '#D97706' : '#16A34A',
                        }}
                      >
                        {stock <= 0 ? 'Out of Stock' : stock <= 5 ? `Low Stock (${stock})` : 'In Stock'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={stock <= 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleProductTileClick(p);
                      }}
                      title="Add to Current Cart"
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 999,
                        border: 'none',
                        background: stock <= 0 ? '#E5E7EB' : '#111317',
                        color: stock <= 0 ? '#9CA3AF' : '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: stock <= 0 ? 'not-allowed' : 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <ShoppingCart size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
            {!filteredProducts.length && (
              <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: 40, color: 'var(--text-muted)', fontSize: 13 }}>
                No matching clothing items found in the central catalog.
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANEL: Obsidian Header + Current Cart + Store/Counter Bar + Totals */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: 0 }}>
          {/* Dark Obsidian Current Cart Header */}
          <div
            style={{
              background: '#111317',
              color: '#FFFFFF',
              padding: '10px 14px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <ShoppingCart size={17} />
              <span style={{ fontSize: 14.5, fontWeight: 700 }}>Current Cart</span>
              {cart.length > 0 && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    background: 'rgba(255,255,255,0.14)',
                    color: '#E4BB71',
                    padding: '2px 8px',
                    borderRadius: 999,
                  }}
                >
                  {cart.reduce((s, c) => s + Number(c.qty || 1), 0)} items
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={!cart.length}
              onClick={() => {
                setCart([]);
                setInvoiceDiscount(0);
              }}
              style={{
                background: 'none',
                border: 'none',
                color: cart.length ? '#E5E7EB' : '#6B7280',
                cursor: cart.length ? 'pointer' : 'not-allowed',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              <Trash2 size={14} /> Clear All
            </button>
          </div>

          {/* Slim Billing Counter Address Strip */}
          <div
            style={{
              padding: '6px 12px',
              background: 'var(--bg-subtle)',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5 }}>
              <Store size={12} style={{ color: '#111317', flexShrink: 0 }} />
              <strong style={{ whiteSpace: 'nowrap' }}>{billingCounterMeta.storeName}</strong>
              <span className="badge badge-slate" style={{ fontSize: 10, padding: '1px 7px' }}>
                {billingCounterMeta.counterLabel}
              </span>
              <span
                style={{
                  color: 'var(--text-muted)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
                title={billingCounterMeta.address}
              >
                · {billingCounterMeta.address}
              </span>
            </div>
            {onNavigate && (
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '2px 8px', fontSize: 10.5, borderRadius: 6, whiteSpace: 'nowrap' }}
                onClick={() => onNavigate('settings')}
              >
                Edit Address
              </button>
            )}
          </div>

          <div style={{ flex: 1, overflowY: 'auto' }}>
            <table className="pos-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Size</th>
                  <th style={{ textAlign: 'center' }}>Qty</th>
                  <th style={{ textAlign: 'right' }}>Price</th>
                  <th style={{ textAlign: 'right' }}>Discount</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                  <th style={{ width: 28 }}></th>
                </tr>
              </thead>
              <tbody>
                {cart.map((item) => {
                  const lineTotal = Math.max(0, item.unit_price * item.qty - Number(item.discount || 0));
                  const variants = item.available_variants || [];
                  return (
                    <tr key={item.variant_id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <img
                            src={resolveImageUrl(item.image_url)}
                            alt=""
                            style={{ width: 34, height: 34, borderRadius: 7, objectFit: 'cover', background: '#F3F4F6', border: '1px solid var(--border-color)' }}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 12.5, maxWidth: 132, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {item.title}
                            </div>
                            <div style={{ fontSize: 10.5, color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                              {item.color && (
                                <>
                                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: item.color_hex || '#6B7280', border: '1px solid rgba(0,0,0,0.2)', display: 'inline-block' }} />
                                  <span>{item.color}</span>
                                  <span>·</span>
                                </>
                              )}
                              <span>{item.sku || `Var #${item.variant_id}`}</span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {variants.length > 1 ? (
                          <select
                            className="select"
                            value={item.variant_id}
                            onChange={(e) => changeCartItemVariant(item.variant_id, e.target.value)}
                            style={{ width: 'auto', minWidth: 72, padding: '3px 6px', fontSize: 11.5, fontWeight: 700, borderRadius: 7 }}
                          >
                            {variants.map((v) => (
                              <option key={v.id} value={v.id} disabled={v.stock <= 0 || !v.is_available}>
                                {v.color ? `${v.color} / ${v.size}` : v.size} {v.stock <= 0 ? '(Out)' : ''}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="badge badge-slate">{item.color ? `${item.color} / ${item.size}` : item.size}</span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', border: '1px solid var(--border-color)', borderRadius: 8, background: 'var(--bg-card)' }}>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.variant_id, -1)}
                            style={{ padding: '4px 6px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-primary)' }}
                          >
                            <Minus size={11} />
                          </button>
                          <span style={{ padding: '0 7px', fontWeight: 700, fontSize: 12 }}>{item.qty}</span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.variant_id, 1)}
                            style={{ padding: '4px 6px', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-primary)' }}
                          >
                            <Plus size={11} />
                          </button>
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={item.unit_price}
                          onChange={(e) => updateCartUnitPrice(item.variant_id, e.target.value)}
                          className="input"
                          title="Edit selling price for this bill (only final price prints on invoice)"
                          style={{ width: 72, padding: '3px 6px', textAlign: 'right', fontSize: 12, fontWeight: 600, borderRadius: 7 }}
                        />
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <input
                          type="number"
                          min="0"
                          value={item.discount || ''}
                          placeholder="₹0"
                          onChange={(e) => updateCartDiscount(item.variant_id, e.target.value)}
                          className="input"
                          style={{ width: 58, padding: '3px 6px', textAlign: 'right', fontSize: 11.5, borderRadius: 7 }}
                        />
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(lineTotal)}</td>
                      <td>
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((c) => c.variant_id !== item.variant_id))}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#EF4444' }}
                          title="Remove Item"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!cart.length && (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '44px 16px', color: 'var(--text-muted)' }}>
                      <ShoppingCart size={28} style={{ margin: '0 auto 8px', opacity: 0.4 }} />
                      <div>Select a clothing product or scan a barcode (`F2`) to start billing</div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Totals Card matching Luxury Reference UI (GST strictly 0%) */}
          <div style={{ padding: '10px 12px 12px', borderTop: '1px solid var(--border-color)', background: 'var(--bg-subtle)' }}>
            {/* Employee Privilege Verification Trigger / Active Badge */}
            <div style={{ marginBottom: 8 }}>
              {empPrivilege ? (
                <div
                  style={{
                    background: '#ECFDF5',
                    border: '1px solid #6EE7B7',
                    borderRadius: 10,
                    padding: '7px 10px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 800, color: '#065F46', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Award size={14} /> Employee Privilege ({empPrivilegeCalc?.discount_percent ?? empPrivilege.discount_percent ?? 20}% OFF)
                    </div>
                    <div style={{ fontSize: 11, color: '#047857', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {empPrivilege.employee?.name} ({empPrivilege.employee?.employee_code || `EMP-${empPrivilege.employee?.id}`})
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ padding: '3px 8px', fontSize: 11, borderColor: '#6EE7B7', color: '#065F46' }}
                    onClick={() => {
                      setEmpPrivilege(null);
                      setEmpPrivilegeCalc(null);
                      setInvoiceDiscount(0);
                    }}
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setEmpVerifyModalOpen(true)}
                  style={{
                    width: '100%',
                    padding: '7px 10px',
                    fontSize: 12,
                    borderColor: '#D9B061',
                    background: 'linear-gradient(135deg, rgba(246,226,186,0.22) 0%, rgba(228,187,113,0.16) 100%)',
                    color: 'var(--text-primary)',
                    fontWeight: 700,
                  }}
                >
                  <Award size={14} color="#B45309" /> EMPLOYEE DISCOUNT / VERIFY EMPLOYEE (20% OFF)
                </button>
              )}
            </div>

            <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: 10, padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12.5, marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>Subtotal</span>
                <span style={{ fontWeight: 700 }}>{formatINR(totals.rawSubtotal)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>
                  {empPrivilege ? `Employee Discount (${empPrivilegeCalc?.discount_percent ?? empPrivilege.discount_percent ?? 20}%)` : 'Discount (₹)'}
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <input
                    type="number"
                    min="0"
                    disabled={Boolean(empPrivilege)}
                    value={empPrivilege ? totals.totalDiscount : (invoiceDiscount || '')}
                    placeholder="0"
                    onChange={(e) => setInvoiceDiscount(e.target.value)}
                    className="input"
                    style={{ width: 72, padding: '2px 7px', textAlign: 'right', fontSize: 12, borderRadius: 6 }}
                  />
                  <span style={{ fontWeight: 700, minWidth: 58, textAlign: 'right', color: empPrivilege ? '#059669' : undefined }}>
                    {formatINR(totals.totalDiscount)}
                  </span>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-secondary)', fontWeight: 500 }}>GST (0%)</span>
                <span style={{ fontWeight: 700 }}>{formatINR(0)}</span>
              </div>
            </div>
            <div
              style={{
                background: '#111317',
                color: '#FFFFFF',
                padding: '11px 16px',
                borderRadius: 10,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                boxShadow: '0 4px 12px rgba(17, 19, 23, 0.16)',
              }}
            >
              <span style={{ fontSize: 15, fontWeight: 700 }}>Total Amount</span>
              <span style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>{formatINR(totals.netPayable)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* BOTTOM ROW: Customer Details + Payment Method + 4 Luxury Action Tiles */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px, 1fr) minmax(300px, 1.35fr) minmax(260px, 1fr)', gap: 10, flexShrink: 0, alignItems: 'stretch' }}>
        {/* Customer Box */}
        <div className="card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <span style={{ fontWeight: 700, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <User size={15} /> Customer Details
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '4px 10px', fontSize: 11.5, borderRadius: 999 }}
                onClick={() => setShowAddCustomer(true)}
              >
                <UserPlus size={12} /> + Add Customer
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: '4px 9px', fontSize: 11.5, borderRadius: 999 }}
                onClick={() => setCustomer({ name: 'Walk-in Customer', phone: '', email: '', id: null, is_walkin: true })}
              >
                Walk-in
              </button>
            </div>
          </div>

          <div style={{ position: 'relative' }}>
            <input
              ref={custSearchInputRef}
              className="input"
              style={{ height: 30, fontSize: 12, borderRadius: 8 }}
              placeholder="Search customer by phone/name (F3)..."
              value={custSearchQ}
              onChange={(e) => searchCustomersLive(e.target.value)}
            />
            {custSuggestions.length > 0 && (
              <div
                className="card"
                style={{
                  position: 'absolute',
                  bottom: 34,
                  left: 0,
                  right: 0,
                  zIndex: 50,
                  maxHeight: 160,
                  overflowY: 'auto',
                  boxShadow: '0 10px 25px rgba(0,0,0,0.18)',
                }}
              >
                {custSuggestions.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCustomer({ id: c.id, name: c.name, phone: c.phone || '', email: c.email || '', is_walkin: false });
                      setCustSuggestions([]);
                      setCustSearchQ('');
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '8px 10px',
                      background: 'none',
                      border: 'none',
                      borderBottom: '1px solid var(--border-color)',
                      cursor: 'pointer',
                      fontSize: 12,
                      color: 'var(--text-primary)',
                    }}
                  >
                    <strong>{c.name}</strong> · {c.phone || 'No phone'} {c.email ? `· ${c.email}` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 8, alignItems: 'end', fontSize: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Name:</span> <strong>{customer.name}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Phone:</span> {customer.phone || 'Walk-in / Optional'}
              </div>
              <div>
                <span style={{ color: 'var(--text-muted)' }}>Email:</span> {customer.email || '—'}
              </div>
            </div>
            <button type="button" className="btn btn-outline" style={{ padding: '6px 12px', fontSize: 11.5, borderRadius: 999 }} onClick={handleViewCustomerHistory}>
              <History size={13} /> View History
            </button>
          </div>
        </div>

        {/* Payment Method Box — Solid Obsidian Active Tile */}
        <div className="card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ fontWeight: 700, fontSize: 13, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <CreditCard size={15} /> Payment Method
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8 }}>
            {[
              { id: 'cash', label: 'Cash', icon: Banknote },
              { id: 'upi', label: 'UPI', icon: Smartphone },
              { id: 'card', label: 'Card', icon: CreditCard },
              { id: 'bank_transfer', label: 'Bank Transfer', icon: Building2 },
              { id: 'split', label: 'Split Payment', icon: Split },
            ].map((pm) => {
              const Icon = pm.icon;
              const active = paymentMethod === pm.id;
              return (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => setPaymentMethod(pm.id)}
                  style={{
                    padding: '9px 6px',
                    borderRadius: 10,
                    border: active ? '1px solid #111317' : '1px solid var(--border-color)',
                    background: active ? '#111317' : 'var(--bg-card)',
                    color: active ? '#FFFFFF' : 'var(--text-primary)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 4,
                    cursor: 'pointer',
                    fontSize: 11.5,
                    fontWeight: 600,
                    boxShadow: active ? '0 4px 10px rgba(17,19,23,0.18)' : 'none',
                    transition: 'all 0.14s ease',
                  }}
                >
                  <Icon size={17} />
                  <span>{pm.label}</span>
                </button>
              );
            })}
          </div>

          {paymentMethod === 'cash' && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12 }}>
              <label style={{ fontWeight: 600 }}>Cash Received (₹):</label>
              <input
                type="number"
                className="input"
                style={{ width: 120, height: 30 }}
                placeholder={String(totals.netPayable)}
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
              />
              <span style={{ color: '#16A34A', fontWeight: 700 }}>
                Change Return: {formatINR(cashReceived ? cashChangeDue : 0)}
              </span>
            </div>
          )}

          {paymentMethod === 'upi' && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => openDesktopYoupiQr()}
                style={{
                  height: 30, padding: '0 10px', borderRadius: 7, border: 'none',
                  background: '#1a1a18', color: '#c9a96e', fontWeight: 700, fontSize: 11.5,
                  cursor: 'pointer', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 5,
                }}
              >
                Live YouPI QR
              </button>
              <button
                type="button"
                onClick={confirmDesktopYoupi}
                title="Manually mark UPI payment collected"
                style={{
                  height: 30, padding: '0 10px', borderRadius: 7, border: 'none',
                  background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: 11.5,
                  cursor: 'pointer', whiteSpace: 'nowrap',
                }}
              >
                ✓ Payment OK
              </button>
              <button
                type="button"
                onClick={() => setCfdDockOpen((o) => !o)}
                title="Customer Display (HDMI / USB Multi-Monitor)"
                style={{
                  height: 30, padding: '0 9px', borderRadius: 7,
                  border: `1.5px solid ${cfdStatus.open ? '#16a34a' : '#c9a96e'}`,
                  background: cfdStatus.open ? '#f0fdf4' : '#fff', color: '#1a1a18',
                  fontWeight: 700, fontSize: 11, cursor: 'pointer', whiteSpace: 'nowrap',
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                }}
              >
                <Monitor size={13} color={cfdStatus.open ? '#16a34a' : '#c9a96e'} />
                {cfdStatus.open ? 'Display ON' : '2nd Screen'}
              </button>
              <input
                className="input"
                style={{ flex: 1, minWidth: 140, height: 30 }}
                placeholder="Enter UPI UTR / Transaction Reference ID..."
                value={upiRef}
                onChange={(e) => setUpiRef(e.target.value)}
              />
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer' }}>
                <input type="checkbox" checked={upiConfirmed} onChange={(e) => setUpiConfirmed(e.target.checked)} />
                UPI Verified
              </label>
            </div>
          )}

          {/* Customer Display Control Dock Trigger (visible on ALL payment methods!) */}
          {paymentMethod !== 'upi' && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
              <button
                type="button"
                onClick={() => setCfdDockOpen((o) => !o)}
                style={{
                  height: 26, padding: '0 9px', borderRadius: 7,
                  border: `1px solid ${cfdStatus.open ? '#16a34a' : '#c9a96e'}`,
                  background: cfdStatus.open ? '#f0fdf4' : '#faf9f6', color: '#1a1a18',
                  fontWeight: 700, fontSize: 11, cursor: 'pointer',
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                }}
              >
                <Monitor size={12} color={cfdStatus.open ? '#16a34a' : '#c9a96e'} />
                {cfdStatus.open ? 'Customer Display Active' : 'Open Customer Display (HDMI / USB)'}
              </button>
            </div>
          )}

          {/* Multi-Monitor Customer Display Control Dock */}
          {cfdDockOpen && (
            <div style={{ marginTop: 8, padding: 10, borderRadius: 10, background: '#1a1a18', color: '#faf9f6', border: '1.5px solid #c9a96e', fontSize: 11.5, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <span style={{ fontWeight: 800, color: '#c9a96e', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Monitor size={13} /> Customer Facing Display ({cfdDisplays.length || 1} Monitor{cfdDisplays.length === 1 ? '' : 's'} Detected)
                </span>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                  {cfdDisplays.length > 0 && (
                    <select value={cfdSelectedDisplayId} onChange={(e) => setCfdSelectedDisplayId(e.target.value)}
                      style={{ height: 26, borderRadius: 6, background: '#2a2a26', color: '#fff', border: '1px solid #c9a96e', fontSize: 11, padding: '0 6px' }}>
                      {cfdDisplays.map((d) => (
                        <option key={d.id} value={d.id}>{d.label} ({d.width}×{d.height})</option>
                      ))}
                    </select>
                  )}
                  <button type="button" onClick={() => launchCustomerDisplay()} style={{ height: 26, padding: '0 10px', borderRadius: 6, border: 'none', background: '#c9a96e', color: '#1a1a18', fontWeight: 800, cursor: 'pointer' }}>
                    {cfdStatus.open ? 'Focus / Move' : 'Launch 2nd Screen'}
                  </button>
                  {cfdStatus.open && (
                    <button type="button" onClick={closeCustomerDisplay} style={{ height: 26, padding: '0 9px', borderRadius: 6, border: 'none', background: '#dc2626', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Close</button>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ color: '#a69f92' }}>Screen Mode:</span>
                {[['auto', 'Auto'], ['bag', 'Bag'], ['catalogue', 'Catalogue'], ['pay', 'UPI Pay']].map(([k, lbl]) => (
                  <button key={k} type="button" onClick={() => setCfdForcedMode(k)}
                    style={{ height: 24, padding: '0 8px', borderRadius: 5, border: '1px solid #c9a96e', background: cfdForcedMode === k ? '#c9a96e' : 'transparent', color: cfdForcedMode === k ? '#1a1a18' : '#faf9f6', fontWeight: 700, fontSize: 10.5, cursor: 'pointer' }}>
                    {lbl}
                  </button>
                ))}
                <button type="button" onClick={pushStandQrToCfd}
                  style={{ height: 24, padding: '0 8px', borderRadius: 5, border: '1px solid #22c55e', background: 'rgba(22,163,74,0.18)', color: '#4ade80', fontWeight: 700, fontSize: 10.5, cursor: 'pointer' }}>
                  Counter QR
                </button>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 'auto', cursor: 'pointer' }}>
                  <input type="checkbox" checked={cfdTouchEnabled} onChange={(e) => setCfdTouchEnabled(e.target.checked)} />
                  Touch Self-Shop
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={cfdSoundEnabled} onChange={(e) => setCfdSoundEnabled(e.target.checked)} />
                  Chime
                </label>
              </div>
              <input
                value={cfdPromoMessage}
                onChange={(e) => setCfdPromoMessage(e.target.value)}
                placeholder="Live Offer / Promo Banner text shown on Customer Display..."
                style={{ height: 26, borderRadius: 6, background: '#11110f', color: '#c9a96e', border: '1px solid rgba(201,169,110,0.4)', fontSize: 11, padding: '0 8px' }}
              />
            </div>
          )}

          {paymentMethod === 'card' && (
            <input
              className="input"
              style={{ height: 30, fontSize: 12 }}
              placeholder="Card Approval Code / Last 4 Digits..."
              value={cardRef}
              onChange={(e) => setCardRef(e.target.value)}
            />
          )}

          {paymentMethod === 'bank_transfer' && (
            <input
              className="input"
              style={{ height: 30, fontSize: 12 }}
              placeholder="NEFT / IMPS / RTGS Reference Number..."
              value={bankRef}
              onChange={(e) => setBankRef(e.target.value)}
            />
          )}

          {paymentMethod === 'split' && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              {splitPayments.map((sp, i) => (
                <div key={i} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                  <select
                    className="select"
                    style={{ width: 84, height: 28, padding: '2px 6px', fontSize: 11.5 }}
                    value={sp.method}
                    onChange={(e) => {
                      const next = [...splitPayments];
                      next[i].method = e.target.value;
                      setSplitPayments(next);
                    }}
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                  </select>
                  <input
                    type="number"
                    className="input"
                    style={{ width: 76, height: 28, padding: '2px 6px', fontSize: 11.5 }}
                    placeholder="₹ Amt"
                    value={sp.amount}
                    onChange={(e) => {
                      const next = [...splitPayments];
                      next[i].amount = e.target.value;
                      setSplitPayments(next);
                    }}
                  />
                  {sp.method !== 'cash' && (
                    <input
                      className="input"
                      style={{ width: 88, height: 28, padding: '2px 6px', fontSize: 11.5 }}
                      placeholder="Ref/UTR"
                      value={sp.reference}
                      onChange={(e) => {
                        const next = [...splitPayments];
                        next[i].reference = e.target.value;
                        setSplitPayments(next);
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 4 Bottom Right Action Tiles (Obsidian Trio + Warm Champagne Gold Complete Sale) */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10 }}>
          <button
            type="button"
            onClick={handleHoldBill}
            className="btn btn-navy"
            style={{ flexDirection: 'column', height: '100%', padding: '12px 8px', borderRadius: 12, textAlign: 'center' }}
            title="Hold Bill (F4)"
          >
            <Pause size={20} />
            <span style={{ fontSize: 12.5 }}>Hold Bill</span>
            <span style={{ fontSize: 10, opacity: 0.72, textDecoration: 'underline' }} onClick={(e) => { e.stopPropagation(); openHoldsDrawer(); }}>
              Resume (Ctrl+B)
            </span>
          </button>

          <button
            type="button"
            onClick={handlePrintLastOrCurrent}
            className="btn btn-navy"
            style={{ flexDirection: 'column', height: '100%', padding: '12px 8px', borderRadius: 12, textAlign: 'center' }}
            title="Print Invoice (F10)"
          >
            <Printer size={20} />
            <span style={{ fontSize: 12.5 }}>Print Invoice</span>
          </button>

          <button
            type="button"
            onClick={() => (lastSaleResult ? handleSendInvoiceWhatsapp() : setDeliveryModalOpen(true))}
            className="btn btn-navy"
            style={{ flexDirection: 'column', height: '100%', padding: '12px 8px', borderRadius: 12, textAlign: 'center', position: 'relative' }}
          >
            <MessageCircle size={20} style={{ color: '#4ADE80' }} />
            <span style={{ fontSize: 12 }}>Send via WhatsApp</span>
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => handleCompleteSale()}
            className="btn btn-gold"
            style={{ flexDirection: 'column', height: '100%', padding: '12px 8px', borderRadius: 12, textAlign: 'center' }}
            title="Complete Sale (F9 / Ctrl+Enter)"
          >
            <Check size={22} strokeWidth={2.5} />
            <span style={{ fontSize: 12.5, fontWeight: 800 }}>{submitting ? 'Processing...' : 'Complete Sale'}</span>
          </button>
        </div>
      </div>

      {/* Variant Colour & Size Picker Modal */}
      {variantPickerProduct && (() => {
        const pickerVars = variantPickerProduct.variants || [];
        const pickerColours = (variantPickerProduct.colours?.length
          ? variantPickerProduct.colours
          : Array.from(
              new Map(
                pickerVars
                  .filter((v) => v.color)
                  .map((v) => {
                    const cn = String(v.color).trim();
                    const cVars = pickerVars.filter((x) => String(x.color || '').trim().toLowerCase() === cn.toLowerCase());
                    const tot = cVars.reduce((s, x) => s + (x.is_available !== false ? Number(x.stock || 0) : 0), 0);
                    return [cn.toLowerCase(), { color_name: cn, color_hex: v.color_hex || '#111827', total_stock: tot, in_stock: tot > 0 }];
                  })
              ).values()
            ));
        const activeColourEntry = pickerColours.find((c) => c.color_name.toLowerCase() === (pickerColour || '').toLowerCase());
        const activeColourImg =
          activeColourEntry?.primary_image ||
          (pickerColour && variantPickerProduct.images_by_color?.[pickerColour]?.[0]?.image_url) ||
          variantPickerProduct.images?.[0] ||
          variantPickerProduct.thumbnail_url ||
          '';
        const visiblePickerVariants = pickerVars.filter((v) =>
          !pickerColour || !pickerColours.length ? true : String(v.color || '').trim().toLowerCase() === pickerColour.trim().toLowerCase()
        );
        const allSizeKeys = Array.from(new Set(pickerVars.map((v) => String(v.size || '').trim()).filter(Boolean)));
        return (
          <div className="modal-backdrop" onClick={() => setVariantPickerProduct(null)}>
            <div className="modal-panel" style={{ width: 620, padding: 20 }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {activeColourImg && (
                    <img
                      src={resolveImageUrl(activeColourImg)}
                      alt={variantPickerProduct.title}
                      style={{ width: 54, height: 64, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--border-color)', background: '#F9FAFB' }}
                    />
                  )}
                  <div>
                    <h3 style={{ fontSize: 16, fontWeight: 700 }}>{variantPickerProduct.title}</h3>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {variantPickerProduct.category} {pickerColour ? `· Colour: ${pickerColour}` : '· Select exact variant'}
                    </div>
                  </div>
                </div>
                <button type="button" className="btn btn-outline" style={{ padding: 6 }} onClick={() => setVariantPickerProduct(null)}>
                  <X size={16} />
                </button>
              </div>

              {pickerColours.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
                    Select Colour ({pickerColours.filter((c) => (c.total_stock ?? 0) > 0 || c.in_stock).length}/{pickerColours.length} in stock)
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {pickerColours.map((c) => {
                      const active = c.color_name.toLowerCase() === (pickerColour || '').toLowerCase();
                      const colStock = c.total_stock !== undefined
                        ? Number(c.total_stock)
                        : pickerVars
                            .filter((v) => String(v.color || '').trim().toLowerCase() === c.color_name.toLowerCase() && v.is_available !== false)
                            .reduce((s, v) => s + Number(v.stock || 0), 0);
                      const isColOut = colStock <= 0;
                      return (
                        <button
                          key={c.color_name}
                          type="button"
                          onClick={() => setPickerColour(c.color_name)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '6px 12px',
                            borderRadius: 999,
                            fontSize: 12,
                            fontWeight: 700,
                            cursor: 'pointer',
                            opacity: isColOut && !active ? 0.55 : 1,
                            border: active ? '2px solid #0F172A' : '1px solid var(--border-color)',
                            background: active ? '#0F172A' : isColOut ? 'var(--bg-subtle)' : 'var(--bg-card)',
                            color: active ? '#fff' : isColOut ? 'var(--text-muted)' : 'var(--text-primary)',
                          }}
                        >
                          <span style={{ width: 12, height: 12, borderRadius: '50%', background: c.color_hex || '#111827', border: '1px solid rgba(0,0,0,0.2)' }} />
                          <span>{c.color_name}</span>
                          <span style={{ fontSize: 10.5, opacity: 0.85 }}>({colStock > 0 ? colStock : 'Out'})</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
                Select Size ({pickerColours.length > 0 ? allSizeKeys.length : visiblePickerVariants.length})
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(126px, 1fr))', gap: 10 }}>
                {(pickerColours.length > 0 ? allSizeKeys.map((sz) => {
                  const v = visiblePickerVariants.find((x) => String(x.size || '').trim().toUpperCase() === sz.toUpperCase()) || null;
                  const otherAvail = pickerVars.filter(
                    (x) =>
                      String(x.size || '').trim().toUpperCase() === sz.toUpperCase() &&
                      x.is_available !== false &&
                      Number(x.stock || 0) > 0 &&
                      String(x.color || '').trim().toLowerCase() !== (pickerColour || '').trim().toLowerCase()
                  );
                  const availHere = Boolean(v && Number(v.stock || 0) > 0 && v.is_available !== false);
                  const canSwitchColour = !availHere && otherAvail.length > 0;
                  const displayVar = v || otherAvail[0] || pickerVars.find((x) => String(x.size || '').trim().toUpperCase() === sz.toUpperCase());
                  return (
                    <button
                      key={v?.id || `sz-${sz}`}
                      type="button"
                      disabled={!availHere && !canSwitchColour}
                      onClick={() => {
                        if (availHere && v) addVariantToCart(variantPickerProduct, v);
                        else if (canSwitchColour && otherAvail[0]) setPickerColour(otherAvail[0].color);
                      }}
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        border: canSwitchColour ? '1.5px dashed #D97706' : '1px solid var(--border-color)',
                        background: availHere ? 'var(--bg-card)' : canSwitchColour ? '#FFFBEB' : 'var(--bg-subtle)',
                        cursor: (availHere || canSwitchColour) ? 'pointer' : 'not-allowed',
                        opacity: (availHere || canSwitchColour) ? 1 : 0.45,
                        textAlign: 'center',
                      }}
                    >
                      <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-primary)' }}>{sz}</div>
                      {availHere && v ? (
                        <>
                          {v.color && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{v.color}</div>}
                          {v.sku && <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 2 }}>{v.sku}</div>}
                          <div style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>{formatINR(resolveItemUnitPrice(variantPickerProduct, v))}</div>
                          <div style={{ fontSize: 11, fontWeight: 600, color: '#16A34A', marginTop: 2 }}>{v.stock} in stock</div>
                        </>
                      ) : canSwitchColour ? (
                        <>
                          <div style={{ fontSize: 10.5, fontWeight: 700, color: '#B45309', marginTop: 3 }}>Out in {pickerColour}</div>
                          <div style={{ fontSize: 10.5, fontWeight: 600, color: '#92400E', marginTop: 2 }}>
                            {otherAvail.length === 1 ? `Switch -> ${otherAvail[0].color} (${otherAvail[0].stock})` : `${otherAvail.length} other colours`}
                          </div>
                        </>
                      ) : (
                        <>
                          {displayVar?.sku && <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 2 }}>{displayVar.sku}</div>}
                          <div style={{ fontSize: 11, fontWeight: 600, color: '#DC2626', marginTop: 4 }}>Out of Stock (All)</div>
                        </>
                      )}
                    </button>
                  );
                }) : visiblePickerVariants.map((v) => {
                  const avail = Number(v.stock || 0) > 0 && v.is_available !== false;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      disabled={!avail}
                      onClick={() => addVariantToCart(variantPickerProduct, v)}
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        border: '1px solid var(--border-color)',
                        background: avail ? 'var(--bg-card)' : 'var(--bg-subtle)',
                        cursor: avail ? 'pointer' : 'not-allowed',
                        opacity: avail ? 1 : 0.45,
                        textAlign: 'center',
                      }}
                    >
                      <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text-primary)' }}>{v.size}</div>
                      {v.color && <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{v.color}</div>}
                      {v.sku && <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 2 }}>{v.sku}</div>}
                      <div style={{ fontSize: 12, fontWeight: 700, marginTop: 4 }}>
                        {formatINR(resolveItemUnitPrice(variantPickerProduct, v))}
                      </div>
                      <div style={{ fontSize: 11, fontWeight: 600, color: avail ? '#16A34A' : '#DC2626', marginTop: 2 }}>
                        {avail ? `${v.stock} in stock` : 'Out of Stock'}
                      </div>
                    </button>
                  );
                }))}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Add Customer Modal */}
      {showAddCustomer && (
        <div className="modal-backdrop" onClick={() => setShowAddCustomer(false)}>
          <div className="modal-panel" style={{ width: 420, padding: 20 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>Register Customer (Central Website + POS)</h3>
            <form onSubmit={handleCreateCustomer} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <input
                className="input"
                placeholder="Customer Full Name *"
                required
                value={newCustForm.name}
                onChange={(e) => setNewCustForm({ ...newCustForm, name: e.target.value })}
              />
              <input
                className="input"
                placeholder="Mobile Number (+91...)"
                value={newCustForm.phone}
                onChange={(e) => setNewCustForm({ ...newCustForm, phone: e.target.value })}
              />
              <input
                type="email"
                className="input"
                placeholder="Email Address (for PDF Invoice delivery)"
                value={newCustForm.email}
                onChange={(e) => setNewCustForm({ ...newCustForm, email: e.target.value })}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowAddCustomer(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-navy">
                  Save Customer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Completed Sale Success / Invoice PDF / Email / WhatsApp Modal */}
      {lastSaleResult && (
        <div className="modal-backdrop" onClick={() => setLastSaleResult(null)}>
          <div className="modal-panel" style={{ width: 520, padding: 22 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="badge badge-green" style={{ padding: '6px 10px', fontSize: 12 }}>
                  <Check size={14} /> Payment Recorded
                </span>
                <strong style={{ fontSize: 15 }}>Invoice #{lastSaleResult.order?.invoice_number || lastSaleResult.sale?.bill_no}</strong>
              </div>
              <button type="button" className="btn btn-outline" style={{ padding: 5 }} onClick={() => setLastSaleResult(null)}>
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: 12, background: 'var(--bg-subtle)', borderRadius: 8, fontSize: 13, marginBottom: 14 }}>
              <div><strong>Order ID:</strong> {lastSaleResult.order?.order_id}</div>
              <div><strong>Bill No:</strong> {lastSaleResult.sale?.bill_no}</div>
              <div><strong>Store &amp; Billing Counter:</strong> {lastSaleResult.order?.store_name || billingCounterMeta.storeName} · {lastSaleResult.order?.counter_name || billingCounterMeta.counterLabel}</div>
              <div><strong>Counter Address:</strong> {lastSaleResult.order?.billing_counter_address || billingCounterMeta.address}</div>
              <div><strong>Customer:</strong> {lastSaleResult.sale?.customer_name}</div>
              <div><strong>Total Paid:</strong> {formatINR(lastSaleResult.sale?.total)} ({String(lastSaleResult.sale?.payment_method || '').toUpperCase()})</div>
              {Number(lastSaleResult.sale?.change_returned || 0) > 0 && (
                <div style={{ color: '#16A34A', fontWeight: 700 }}>
                  Change to Return: {formatINR(lastSaleResult.sale?.change_returned)}
                </div>
              )}
              {lastSaleResult.comm_status?.whatsapp && (
                <div style={{ color: '#16A34A', fontWeight: 700, marginTop: 4 }}>
                  WhatsApp PDF Delivered ({lastSaleResult.comm_status.whatsapp_mode_used === 'device_own' ? 'Device QR' : 'System'} +{lastSaleResult.comm_status.whatsapp_sender_phone || 'Connected'})
                </div>
              )}
              {lastSaleResult.comm_status?.whatsapp_error && (
                <div style={{ color: '#DC2626', fontSize: 12, marginTop: 4 }}>
                  WhatsApp Auto-Send Note: {lastSaleResult.comm_status.whatsapp_error}
                </div>
              )}
            </div>

            <div style={{ marginBottom: 10, display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>WhatsApp Channel:</span>
              <select className="select" style={{ width: 'auto', padding: '4px 8px', fontSize: 12 }} value={waSendMode} onChange={(e) => setWaSendMode(e.target.value)}>
                <option value="auto_fallback">Smart Both (Device → System)</option>
                <option value="device_own">This POS Device QR</option>
                <option value="system_default">System Server Default</option>
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
              <button type="button" className="btn btn-navy" onClick={() => handlePrintLastOrCurrent()}>
                <Printer size={15} /> Print 80mm Thermal Receipt
              </button>
              <button
                type="button"
                className="btn btn-blue"
                onClick={() => handleOpenCentralPdf(lastSaleResult.order?.order_id)}
              >
                <FileText size={15} /> Open A4 Central Invoice PDF
              </button>
              <button type="button" className="btn btn-outline" onClick={handleSendInvoiceEmail}>
                <Mail size={15} /> Email Invoice PDF
              </button>
              <button type="button" className="btn btn-green" onClick={handleSendInvoiceWhatsapp}>
                <MessageCircle size={15} /> Send Invoice on WhatsApp
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Email/WhatsApp Delivery Prompt */}
      {deliveryModalOpen && (
        <div className="modal-backdrop" onClick={() => setDeliveryModalOpen(false)}>
          <div className="modal-panel" style={{ width: 440, padding: 20 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Send Invoice PDF via Email / WhatsApp</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 600, marginBottom: 3 }}>WhatsApp Sender Option</label>
                <select className="select" value={waSendMode} onChange={(e) => setWaSendMode(e.target.value)}>
                  <option value="auto_fallback">Smart Both (Device QR → System Fallback)</option>
                  <option value="device_own">This Device's Own QR WhatsApp</option>
                  <option value="system_default">System Server Default WhatsApp</option>
                </select>
              </div>
              <input
                className="input"
                placeholder="WhatsApp Number (+91...)"
                value={manualWhatsapp}
                onChange={(e) => setManualWhatsapp(e.target.value)}
              />
              <input
                type="email"
                className="input"
                placeholder="Customer Email"
                value={manualEmail}
                onChange={(e) => setManualEmail(e.target.value)}
              />
              {waStatusNote && (
                <div style={{ padding: 8, borderRadius: 8, fontSize: 12, background: waStatusNote.startsWith('Error:') ? '#FEE2E2' : '#DCFCE7', color: waStatusNote.startsWith('Error:') ? '#991B1B' : '#166534' }}>
                  {waStatusNote}
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                {waFallbackUrl ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    style={{ fontSize: 11.5 }}
                    onClick={() => {
                      if (window.posDesktop?.openExternal) window.posDesktop.openExternal(waFallbackUrl);
                      else window.open(waFallbackUrl, '_blank');
                    }}
                  >
                    Open Desktop WhatsApp (wa.me)
                  </button>
                ) : <span />}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-outline" onClick={handleSendInvoiceEmail}>
                    <Mail size={14} /> Send Email
                  </button>
                  <button type="button" className="btn btn-green" onClick={handleSendInvoiceWhatsapp}>
                    <MessageCircle size={14} /> Send WhatsApp PDF
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Holds Modal */}
      {showHoldsModal && (
        <div className="modal-backdrop" onClick={() => setShowHoldsModal(false)}>
          <div className="modal-panel" style={{ width: 520, padding: 20 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700 }}>Held Bills</h3>
              <button type="button" className="btn btn-outline" style={{ padding: 5 }} onClick={() => setShowHoldsModal(false)}>
                <X size={16} />
              </button>
            </div>
            {holdsList.map((h) => (
              <div
                key={h.hold_code}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: 10,
                  borderBottom: '1px solid var(--border-color)',
                }}
              >
                <div>
                  <strong>{h.hold_code}</strong> · {h.customer_name || 'Walk-in'}
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{new Date(h.created_at).toLocaleString('en-IN')}</div>
                </div>
                <button type="button" className="btn btn-blue" style={{ padding: '5px 12px' }} onClick={() => resumeHeldBill(h.hold_code)}>
                  Resume
                </button>
              </div>
            ))}
            {!holdsList.length && <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>No held bills right now.</div>}
          </div>
        </div>
      )}

      {/* Customer History Modal */}
      {custHistoryModal && (
        <div className="modal-backdrop" onClick={() => setCustHistoryModal(null)}>
          <div className="modal-panel" style={{ width: 640, padding: 20 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16, fontWeight: 700 }}>
                Customer Purchase History ({custHistoryModal.customer?.name || customer.name})
              </h3>
              <button type="button" className="btn btn-outline" style={{ padding: 5 }} onClick={() => setCustHistoryModal(null)}>
                <X size={16} />
              </button>
            </div>
            <table className="pos-table">
              <thead>
                <tr>
                  <th>Order / Invoice</th>
                  <th>Channel</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {(custHistoryModal.orders || []).map((o) => (
                  <tr key={o.order_id}>
                    <td>
                      <strong>{o.invoice_number || o.order_id}</strong>
                    </td>
                    <td>
                      <span className={`badge ${o.sales_channel === 'POS' ? 'badge-purple' : 'badge-green'}`}>{o.sales_channel}</span>
                    </td>
                    <td>{new Date(o.created_at).toLocaleDateString('en-IN')}</td>
                    <td>{o.status}</td>
                    <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(o.total)}</td>
                  </tr>
                ))}
                {!(custHistoryModal.orders || []).length && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', padding: 20 }}>
                      No previous orders found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* YouPI-PG Live UPI QR Modal (Desktop POS) */}
      {youpiModal.open && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(18,18,16,0.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ width: '100%', maxWidth: 400, background: '#faf9f6', borderRadius: 18, overflow: 'hidden', border: '2px solid #c9a96e', boxShadow: '0 24px 60px rgba(0,0,0,0.4)' }}>
            <div style={{ background: '#1a1a18', color: '#faf9f6', padding: '16px 18px', borderBottom: '2px solid #c9a96e', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: '0.04em' }}>Shri Ram Clothings</div>
                <div style={{ fontSize: 10.5, color: '#c9a96e', textTransform: 'uppercase', letterSpacing: '0.12em' }}>POS Direct UPI · YouPI-PG</div>
              </div>
              <button type="button" onClick={() => setYoupiModal({ open: false, loading: false, session: null, error: '' })} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', width: 30, height: 30, borderRadius: 99, cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ padding: 20, textAlign: 'center' }}>
              {youpiModal.loading ? (
                <div style={{ padding: '40px 0', color: '#5a5750', fontSize: 13 }}>Generating live UPI QR...</div>
              ) : youpiModal.error ? (
                <div style={{ padding: '20px 0', color: '#dc2626', fontSize: 13 }}>{youpiModal.error}</div>
              ) : youpiModal.session ? (
                <>
                  <div style={{ fontSize: 26, fontWeight: 900, color: '#1a1a18', marginBottom: 4 }}>{formatINR(youpiModal.session.amount)}</div>
                  <div style={{ fontSize: 11.5, color: '#8c877e', marginBottom: 12 }}>
                    Ref: <strong style={{ fontFamily: 'monospace' }}>{youpiModal.session.orderRef}</strong> · Expires in {String(Math.floor(youpiCountdown / 60)).padStart(2, '0')}:{String(youpiCountdown % 60).padStart(2, '0')}
                  </div>
                  {youpiModal.session.qrSvg && (
                    <div style={{ width: 210, height: 210, margin: '0 auto 12px', padding: 8, background: '#fff', border: '1.5px solid #e6e0d8', borderRadius: 12 }} dangerouslySetInnerHTML={{ __html: youpiModal.session.qrSvg.replace('<svg ', '<svg style="width:100%;height:100%;display:block" ') }} />
                  )}
                  <div style={{ fontSize: 12, fontWeight: 700, color: '#1a1a18', background: '#f2ede6', display: 'inline-block', padding: '5px 12px', borderRadius: 99, marginBottom: 14 }}>{youpiModal.session.payeeVpa}</div>
                  <input
                    className="input"
                    style={{ width: '100%', height: 34, marginBottom: 10 }}
                    placeholder="Optional UTR / Ref # (auto-fills if observer active)"
                    value={upiRef}
                    onChange={(e) => setUpiRef(e.target.value)}
                  />
                  <button type="button" onClick={confirmDesktopYoupi} style={{ width: '100%', padding: '11px', borderRadius: 10, border: 'none', background: '#16a34a', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer' }}>
                    ✓ Confirm Payment Received
                  </button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Employee Privilege Verification Modal */}
      <DesktopEmployeeVerifyModal
        open={empVerifyModalOpen}
        onClose={() => setEmpVerifyModalOpen(false)}
        isOnline={isOnline}
        notify={notify}
        onVerified={(verifiedPayload) => {
          setEmpPrivilege(verifiedPayload);
          if (customer.is_walkin && !customer.phone && !customer.email && verifiedPayload.employee) {
            setCustomer({
              name: verifiedPayload.employee.name || 'Employee',
              phone: verifiedPayload.employee.phone || '',
              email: verifiedPayload.employee.email || '',
              id: null,
              is_walkin: false,
            });
          }
        }}
      />
    </div>
  );
}

function KpiCard({ icon: Icon, variant = 'light', chartType = 'wave', value, label, trend }) {
  const isDark = variant === 'dark';
  return (
    <div
      style={{
        background: isDark ? 'linear-gradient(135deg, #171920 0%, #101115 100%)' : 'var(--bg-card)',
        color: isDark ? '#FFFFFF' : 'var(--text-primary)',
        border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid var(--border-color)',
        borderRadius: 12,
        padding: '12px 14px',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        position: 'relative',
        overflow: 'hidden',
        boxShadow: isDark ? '0 8px 20px rgba(17,19,23,0.16)' : '0 2px 6px rgba(17,19,23,0.04)',
      }}
    >
      <div
        style={{
          width: 40,
          height: 40,
          borderRadius: 10,
          background: isDark ? 'rgba(255,255,255,0.08)' : 'var(--bg-subtle)',
          border: isDark ? '1px solid rgba(255,255,255,0.12)' : '1px solid var(--border-color)',
          color: isDark ? '#FFFFFF' : '#111317',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          zIndex: 1,
        }}
      >
        <Icon size={19} />
      </div>
      <div style={{ minWidth: 0, flex: 1, zIndex: 1 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.15, letterSpacing: '-0.02em' }}>{value}</div>
          {trend && (
            <span style={{ fontSize: 10.5, fontWeight: 700, color: '#22C55E', display: 'inline-flex', alignItems: 'center', gap: 2 }}>
              <TrendingUp size={10} /> {trend}
            </span>
          )}
        </div>
        <div style={{ fontSize: 11.5, color: isDark ? '#9CA3AF' : 'var(--text-muted)', marginTop: 2 }}>{label}</div>
      </div>

      {/* Decorative subtle sparkline or mini bars matching Luxury Reference */}
      {chartType === 'wave' && (
        <svg
          width="66"
          height="32"
          viewBox="0 0 66 32"
          fill="none"
          style={{ position: 'absolute', right: 8, bottom: 4, opacity: isDark ? 0.25 : 0.35, pointerEvents: 'none' }}
        >
          <path
            d="M2 27C10 26 14 18 22 20C30 22 34 11 43 13C51 15 56 6 64 4"
            stroke={isDark ? '#E4BB71' : '#111317'}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )}
      {chartType === 'bars' && (
        <svg
          width="54"
          height="32"
          viewBox="0 0 54 32"
          fill="none"
          style={{ position: 'absolute', right: 10, bottom: 6, opacity: 0.22, pointerEvents: 'none' }}
        >
          <rect x="4" y="20" width="5" height="10" rx="1.5" fill="#FFFFFF" />
          <rect x="13" y="15" width="5" height="15" rx="1.5" fill="#FFFFFF" />
          <rect x="22" y="18" width="5" height="12" rx="1.5" fill="#FFFFFF" />
          <rect x="31" y="9" width="5" height="21" rx="1.5" fill="#FFFFFF" />
          <rect x="40" y="4" width="5" height="26" rx="1.5" fill="#E4BB71" />
        </svg>
      )}
    </div>
  );
}
