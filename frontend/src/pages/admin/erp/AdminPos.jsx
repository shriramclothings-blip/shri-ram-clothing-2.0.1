import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Search, X, ShoppingCart, Trash2, Plus, Minus,
  CreditCard, Wallet, Banknote, QrCode, CheckSquare,
  Gift, Building2, ScanLine, Printer, RotateCcw,
  ChevronDown, ChevronUp, CheckCircle2, Clock, LogIn, LogOut, History, Users, BadgePercent,
} from 'lucide-react';
import api from '../../../utils/api';
import toast from 'react-hot-toast';
import PosEmployeeIdPanel from '../../../components/idcards/PosEmployeeIdPanel';
import PosEmployeeVerifyModal from '../../../components/idcards/PosEmployeeVerifyModal';
import YoupiPaymentModal from '../../../components/YoupiPaymentModal';
import { Monitor } from 'lucide-react';
import { pushCfdState, subscribeCfdCustomerActions, playCfdChime } from '../../../utils/cfdBridge';

/*  shared input style  */
const inp = {
  width: '100%', padding: '8px 10px', fontSize: 13,
  border: '1.5px solid #e5e7eb', borderRadius: 8,
  outline: 'none', fontFamily: 'inherit', color: '#111827', background: '#fff',
};

const PAYMENT_METHODS = [
  { key: 'cash',         label: 'Cash',         Icon: Banknote    },
  { key: 'upi',          label: 'UPI',           Icon: QrCode      },
  { key: 'card',         label: 'Card',          Icon: CreditCard  },
  { key: 'wallet',       label: 'Wallet',        Icon: Wallet      },
  { key: 'cheque',       label: 'Cheque',        Icon: CheckSquare },
  { key: 'gift_card',    label: 'Gift Card',     Icon: Gift        },
  { key: 'store_credit', label: 'Store Credit',  Icon: Building2   },
  { key: 'bank',         label: 'Bank',          Icon: Building2   },
];

/*  print styles injected once  */
const PRINT_STYLE = `@media print {
  body * { visibility: hidden !important; }
  #pos-invoice, #pos-invoice * { visibility: visible !important; }
  #pos-invoice { position: fixed !important; left: 0; top: 0; width: 80mm; background: #fff !important; }
}`;

export default function AdminPos() {
  /*  state  */
  const [search, setSearch]             = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [cart, setCart]                 = useState([]);
  const [paymentMethod, setPaymentMethod] = useState('cash');
  const [splitPayments, setSplitPayments] = useState([{ method: 'cash', amount: '' }]);
  const [isSplitMode, setIsSplitMode]   = useState(false);
  const [amountEntered, setAmountEntered] = useState('');
  const [overview, setOverview]         = useState(null);
  const [customerId, setCustomerId]     = useState(null);
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [customerPhone, setCustomerPhone] = useState('');
  const [showCustomerMenu, setShowCustomerMenu] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', email: '' });
  const [holds, setHolds]               = useState([]);
  const [showHolds, setShowHolds]       = useState(false);
  const [completedSale, setCompletedSale] = useState(null);
  const [saving, setSaving]             = useState(false);
  const [searching, setSearching]       = useState(false);

  // Shift management state
  const [activeShift, setActiveShift]       = useState(null);
  const [shiftLoading, setShiftLoading]     = useState(true);
  const [openingCash, setOpeningCash]       = useState('');
  const [openingShift, setOpeningShift]     = useState(false);
  const [showCloseShift, setShowCloseShift] = useState(false);
  const [closingCash, setClosingCash]       = useState('');
  const [closingShift, setClosingShift]     = useState(false);
  const [reconciliation, setReconciliation] = useState(null);
  const [showShiftHistory, setShowShiftHistory] = useState(false);
  const [shiftHistory, setShiftHistory]     = useState([]);
  const [posSection, setPosSection]         = useState('billing'); // 'billing' | 'employee_id'
  const [verifyEmpOpen, setVerifyEmpOpen]   = useState(false);
  const [verifiedEmp, setVerifiedEmp]       = useState(null);
  const [empDiscountCalc, setEmpDiscountCalc] = useState(null);
  const [youpiPosModal, setYoupiPosModal]   = useState({ open: false, session: null });
  const [youpiStarting, setYoupiStarting]   = useState(false);
  const [cfdPromo, setCfdPromo]             = useState('New Festive Collection — Pay via Direct UPI (0% Fee)');
  const [cfdTouch, setCfdTouch]             = useState(true);
  const [cfdMode, setCfdMode]               = useState('auto');
  const [cfdDone, setCfdDone]               = useState(null);

  const searchRef   = useRef(null);
  const debounceRef = useRef(null);

  /*  Load active shift  */
  const loadShift = useCallback(async () => {
    setShiftLoading(true);
    try {
      const res = await api.get('/erp/pos/shift/active');
      setActiveShift(res.data.session || null);
    } catch { setActiveShift(null); }
    finally { setShiftLoading(false); }
  }, []);

  useEffect(() => { loadShift(); }, [loadShift]);

  const handleOpenShift = async () => {
    if (!openingCash && openingCash !== '0') return toast.error('Enter opening cash amount');
    setOpeningShift(true);
    try {
      const res = await api.post('/erp/pos/shift/open', { opening_cash: Number(openingCash) });
      setActiveShift(res.data.session);
      setOpeningCash('');
      toast.success('Shift opened');
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to open shift'); }
    finally { setOpeningShift(false); }
  };

  const handleCloseShift = async () => {
    if (!activeShift) return;
    setClosingShift(true);
    try {
      const res = await api.post('/erp/pos/shift/close', {
        session_id: activeShift.id,
        closing_cash: Number(closingCash),
      });
      setReconciliation(res.data.reconciliation);
      setActiveShift(null);
      setClosingCash('');
      toast.success('Shift closed');
    } catch (err) { toast.error(err.response?.data?.message || 'Failed to close shift'); }
    finally { setClosingShift(false); }
  };

  const loadShiftHistory = async () => {
    try {
      const res = await api.get('/erp/pos/shifts?limit=20');
      setShiftHistory(res.data.sessions || []);
    } catch {}
  };

  const fmtMoney = (n) => `${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  /*  load overview  */
  const loadOverview = useCallback(async () => {
    try {
      const res = await api.get('/erp/pos/overview');
      setOverview(res.data);
    } catch { /* silent */ }
  }, []);

  useEffect(() => { loadOverview(); }, [loadOverview]);

  /*  search (distinguishes product barcodes from Employee ID QR/Barcodes non-intrusively)  */
  const doSearch = useCallback(async (q) => {
    if (!q || q.length < 1) { setSearchResults([]); setShowDropdown(false); return; }
    setSearching(true);
    try {
      const res = await api.get(`/erp/pos/search?q=${encodeURIComponent(q)}`);
      const prods = res.data.products || [];
      setSearchResults(prods);
      setShowDropdown(true);

      // If no product matched and input looks like an Employee ID Card barcode or verify URL, verify automatically!
      const trimmed = q.trim();
      if (!prods.length && (/^(SRCL|MGR|ADM|STR|WHS|SEC|VIS|CNT)-[0-9]+$/i.test(trimmed) || trimmed.includes('/verify/'))) {
        try {
          const isQr = trimmed.includes('/verify/');
          const vRes = await api.post('/v1/employee-benefits/verify', {
            method: isQr ? 'qr' : 'barcode',
            code: trimmed,
          });
          if (vRes.data?.verified) {
            setVerifiedEmp({
              employee_id: vRes.data.employee.id,
              card_id: vRes.data.card?.id || null,
              verification_method: vRes.data.verification_method,
              verification_ref: vRes.data.verification_ref,
              cashier_confirmed_identity: !vRes.data.require_cashier_identity_confirmation,
              discount_percent: vRes.data.discount_percent,
              employee: vRes.data.employee,
              card: vRes.data.card,
            });
            setSearch('');
            setShowDropdown(false);
            if (vRes.data.require_cashier_identity_confirmation) setVerifyEmpOpen(true);
            else toast.success(`Employee verified: ${vRes.data.employee.name} (${vRes.data.discount_percent}% OFF)`);
          }
        } catch (err) {
          toast.error(err.response?.data?.message || 'Invalid employee ID card');
        }
      }
    } catch { setSearchResults([]); }
    finally { setSearching(false); }
  }, []);

  /*  Auto-recalculate POS Employee Privilege Discount when cart or verified employee changes  */
  useEffect(() => {
    if (!verifiedEmp?.employee_id || !cart.length) {
      setEmpDiscountCalc(null);
      return;
    }
    api.post('/v1/employee-benefits/calculate', {
      channel: 'website_pos',
      employee_id: verifiedEmp.employee_id,
      card_id: verifiedEmp.card_id || null,
      items: cart.map((i) => ({
        inventory_item_id: i.inventory_item_id,
        unit_price: Number(i.unit_price || 0),
        quantity: Number(i.quantity || 1),
      })),
    })
      .then((res) => setEmpDiscountCalc(res.data?.eligible && res.data?.applied ? res.data : null))
      .catch(() => setEmpDiscountCalc(null));
  }, [verifiedEmp?.employee_id, verifiedEmp?.card_id, cart]);

  /*  If shift loading, show spinner  */
  if (shiftLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: 300, color: '#9ca3af', fontSize: 14 }}>
        Loading POS
      </div>
    );
  }

  /*  Reconciliation result screen  */
  if (reconciliation) {
    return (
      <div style={{ maxWidth: 480, margin: '0 auto', padding: 24 }}>
        <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #f3f4f6', padding: 28 }}>
          <div style={{ fontSize: 18, fontWeight: 800, color: '#111827', marginBottom: 20, textAlign: 'center' }}>
            Shift Closed  Reconciliation
          </div>
          {[
            ['Opening Cash',   fmtMoney(reconciliation.opening_cash)],
            ['Cash Sales',     fmtMoney(reconciliation.cash_sales)],
            ['Expected Cash',  fmtMoney(reconciliation.expected_cash)],
            ['Actual Cash',    fmtMoney(reconciliation.actual_cash)],
            ['Variance',       fmtMoney(reconciliation.variance)],
            ['Total Bills',    reconciliation.total_bills],
            ['Total Sales',    fmtMoney(reconciliation.total_sales)],
          ].map(([label, value]) => (
            <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f3f4f6', fontSize: 14 }}>
              <span style={{ color: '#6b7280' }}>{label}</span>
              <span style={{ fontWeight: 700, color: label === 'Variance' ? (reconciliation.variance >= 0 ? '#16a34a' : '#dc2626') : '#111827' }}>{value}</span>
            </div>
          ))}
          <button onClick={() => { setReconciliation(null); loadShift(); }}
            style={{ width: '100%', marginTop: 20, padding: '12px 0', borderRadius: 10, border: 'none', background: '#c9a96e', color: '#fff', fontWeight: 700, fontSize: 14, cursor: 'pointer' }}>
            Start New Shift
          </button>
        </div>
      </div>
    );
  }

  /*  Shift History modal  */
  const ShiftHistoryModal = () => (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 700, maxHeight: '80vh', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span style={{ fontWeight: 700, fontSize: 15, color: '#111827' }}>Shift History</span>
          <button onClick={() => setShowShiftHistory(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={18} /></button>
        </div>
        <div style={{ overflowY: 'auto', flex: 1 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr style={{ background: '#f9fafb' }}>
                {['Cashier', 'Opened', 'Closed', 'Opening Cash', 'Closing Cash', 'Bills', 'Total Sales', 'Status'].map(h => (
                  <th key={h} style={{ textAlign: 'left', padding: '8px 12px', fontSize: 10, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shiftHistory.length === 0 ? (
                <tr><td colSpan={8} style={{ padding: 32, textAlign: 'center', color: '#9ca3af' }}>No shift history</td></tr>
              ) : shiftHistory.map(s => (
                <tr key={s.id} style={{ borderTop: '1px solid #f9fafb' }}>
                  <td style={{ padding: '8px 12px', fontWeight: 600, color: '#111827' }}>{s.cashier_name || ''}</td>
                  <td style={{ padding: '8px 12px', color: '#6b7280', whiteSpace: 'nowrap' }}>{s.opened_at ? new Date(s.opened_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</td>
                  <td style={{ padding: '8px 12px', color: '#6b7280', whiteSpace: 'nowrap' }}>{s.closed_at ? new Date(s.closed_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</td>
                  <td style={{ padding: '8px 12px' }}>{Number(s.opening_cash || 0).toFixed(2)}</td>
                  <td style={{ padding: '8px 12px' }}>{s.closing_cash ? `${Number(s.closing_cash).toFixed(2)}` : ''}</td>
                  <td style={{ padding: '8px 12px' }}>{s.total_bills || 0}</td>
                  <td style={{ padding: '8px 12px', fontWeight: 700, color: '#c9a96e' }}>{s.total_sales ? `${Number(s.total_sales).toFixed(2)}` : ''}</td>
                  <td style={{ padding: '8px 12px' }}>
                    <span style={{ background: s.status === 'open' ? '#dcfce7' : '#f3f4f6', color: s.status === 'open' ? '#166534' : '#6b7280', fontSize: 10, fontWeight: 700, padding: '2px 7px', borderRadius: 100 }}>
                      {s.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  /*  Shift Open Gate  shown when no active shift  */
  if (posSection === 'employee_id') {
    return (
      <div style={{ fontFamily: 'inherit' }}>
        <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button onClick={() => setPosSection('billing')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: '1.5px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 700, color: '#112239' }}>
            ← Back to POS Billing Counter
          </button>
        </div>
        <PosEmployeeIdPanel />
      </div>
    );
  }

  if (!activeShift) {
    return (
      <div style={{ maxWidth: 420, margin: '40px auto' }}>
        {showShiftHistory && <ShiftHistoryModal />}
        <div style={{ background: '#fff', borderRadius: 16, border: '1px solid #f3f4f6', padding: 32, textAlign: 'center' }}>
          <div style={{ width: 56, height: 56, borderRadius: 14, background: '#fff7ed', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <LogIn size={26} color="#c9a96e" />
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: '#111827', marginBottom: 8 }}>Open POS Shift</div>
          <div style={{ fontSize: 13, color: '#6b7280', marginBottom: 24 }}>Enter the opening cash amount to start billing for this shift.</div>
          <div style={{ textAlign: 'left', marginBottom: 16 }}>
            <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Opening Cash ()</label>
            <input type="number" min="0" step="1" value={openingCash} onChange={e => setOpeningCash(e.target.value)}
              placeholder="0.00" style={{ ...inp, fontSize: 20, fontWeight: 700, textAlign: 'center', padding: '14px 12px' }}
              onKeyDown={e => e.key === 'Enter' && handleOpenShift()} autoFocus />
          </div>
          <button onClick={handleOpenShift} disabled={openingShift}
            style={{ width: '100%', padding: '13px 0', borderRadius: 10, border: 'none', background: '#c9a96e', color: '#fff', fontWeight: 700, fontSize: 15, cursor: 'pointer', marginBottom: 12 }}>
            {openingShift ? 'Opening' : 'Open Shift & Start Billing'}
          </button>
          <button onClick={() => { setShowShiftHistory(true); loadShiftHistory(); }}
            style={{ width: '100%', padding: '10px 0', borderRadius: 10, border: '1.5px solid #e5e7eb', background: '#fff', color: '#374151', fontWeight: 600, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <History size={14} /> View Shift History
          </button>
        </div>
      </div>
    );
  }

  /*  Close Shift Modal  */
  const CloseShiftModal = () => (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: '#fff', borderRadius: 16, padding: 28, width: '100%', maxWidth: 420, boxShadow: '0 16px 48px rgba(0,0,0,0.18)' }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: '#111827', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 8 }}>
          <LogOut size={18} color="#c9a96e" /> Close Shift
        </div>
        <div style={{ background: '#f9fafb', borderRadius: 10, padding: '12px 14px', marginBottom: 16, fontSize: 12 }}>
          {[
            ['Opened at', activeShift.opened_at ? new Date(activeShift.opened_at).toLocaleString('en-IN') : ''],
            ['Opening Cash', fmtMoney(activeShift.opening_cash)],
            ['Bills Completed', activeShift.bill_count || 0],
            ['Running Total', fmtMoney(activeShift.running_total)],
          ].map(([k, v]) => (
            <div key={k} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span style={{ color: '#6b7280' }}>{k}</span><span style={{ fontWeight: 600 }}>{v}</span>
            </div>
          ))}
        </div>
        <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 4 }}>Actual Closing Cash ()</label>
        <input type="number" min="0" step="1" value={closingCash} onChange={e => setClosingCash(e.target.value)}
          placeholder="Enter cash in drawer" style={{ ...inp, marginBottom: 16 }} autoFocus />
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={handleCloseShift} disabled={closingShift || !closingCash}
            style={{ flex: 1, padding: '11px 0', borderRadius: 10, border: 'none', background: '#ef4444', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
            {closingShift ? 'Closing' : 'Close Shift'}
          </button>
          <button onClick={() => setShowCloseShift(false)}
            style={{ flex: 1, padding: '11px 0', borderRadius: 10, border: '1.5px solid #e5e7eb', background: '#fff', color: '#374151', fontWeight: 600, cursor: 'pointer' }}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );

  /*  cart calculations  */
  const subtotal      = cart.reduce((s, i) => s + (empDiscountCalc?.applied ? Number(i.unit_price || 0) * Number(i.quantity || 1) : i.line_total), 0);
  const manualDiscSum = cart.reduce((s, i) => s + (i.discount || 0), 0);
  const empDiscAmt    = empDiscountCalc?.applied ? Number(empDiscountCalc.discount_amount || 0) : 0;
  const discountTotal = empDiscAmt > 0 ? empDiscAmt : manualDiscSum;
  const taxTotal      = 0;
  const grandTotal    = empDiscAmt > 0 ? Math.max(0, subtotal - empDiscAmt) : (subtotal - manualDiscSum);
  const roundOff      = 0;
  const grandFinal    = grandTotal + roundOff;

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearch(val);
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => doSearch(val), 400);
  };

  const resetCustomer = () => {
    setCustomerId(null);
    setCustomerName('Walk-in Customer');
    setCustomerPhone('');
    setCustomerQuery('');
  };

  const selectCustomer = (customer) => {
    setCustomerId(customer.id);
    setCustomerName(customer.name || 'Walk-in Customer');
    setCustomerPhone(customer.phone || '');
    setShowCustomerMenu(false);
  };

  const visibleCustomers = (overview?.customers || []).filter((customer) => {
    const query = customerQuery.trim().toLowerCase();
    if (!query) return true;
    return [customer.name, customer.phone, customer.customer_code]
      .filter(Boolean)
      .some((value) => value.toLowerCase().includes(query));
  });

  const createCustomer = async () => {
    if (!newCustomer.name.trim()) return toast.error('Customer name is required');
    setSaving(true);
    try {
      const res = await api.post('/erp/customers', newCustomer);
      const created = res.data;
      setOverview((prev) => ({
        ...prev,
        customers: [created, ...(prev?.customers || [])].slice(0, 12),
      }));
      selectCustomer(created);
      setCustomerModalOpen(false);
      setNewCustomer({ name: '', phone: '', email: '' });
      toast.success('Customer created');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create customer');
    } finally {
      setSaving(false);
    }
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'Enter') {
      clearTimeout(debounceRef.current);
      doSearch(search);
    }
  };

  /*  add to cart  */
  const addToCart = (product) => {
    setCart(prev => {
      const existing = prev.find(i => i.id === product.id);
      if (existing) {
        return prev.map(i => i.id === product.id
          ? { ...i, quantity: i.quantity + 1, line_total: (i.quantity + 1) * i.unit_price }
          : i
        );
      }
      const unitPrice = parseFloat(product.selling_price || product.price || product.unit_price || 0);
      return [...prev, {
        id: product.id,
        inventory_item_id: product.inventory_item_id || product.id,
        title: product.title || product.name,
        sku: product.sku || '',
        quantity: 1,
        unit_price: unitPrice,
        discount: 0,
        gst_rate: product.gst_rate || 0,
        line_total: unitPrice,
      }];
    });
    setSearch('');
    setShowDropdown(false);
    setSearchResults([]);
  };

  /*  update cart row  */
  const updateCart = (id, field, value) => {
    setCart(prev => prev.map(i => {
      if (i.id !== id) return i;
      const updated = { ...i, [field]: value };
      if (field === 'quantity' || field === 'unit_price') {
        updated.line_total = (updated.quantity || 0) * (updated.unit_price || 0);
      }
      return updated;
    }));
  };

  const removeFromCart = (id) => setCart(prev => prev.filter(i => i.id !== id));

  /*  hold bill  */
  const holdBill = async () => {
    if (!cart.length) return toast.error('Cart is empty');
    try {
      const res = await api.post('/erp/pos/hold', {
        cart_payload: cart,
        customer_name: customerName,
        total: grandFinal,
      });
      toast.success(`Bill held: ${res.data.hold_code}`);
      setCart([]);
      resetCustomer();
      loadOverview();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to hold bill');
    }
  };

  /*  load holds  */
  const loadHolds = async () => {
    try {
      const res = await api.get('/erp/pos/holds');
      setHolds(res.data.holds || []);
      setShowHolds(true);
    } catch {
      toast.error('Failed to load held bills');
    }
  };

  /*  resume hold  */
  const resumeHold = async (holdCode) => {
    try {
      const res = await api.post(`/erp/pos/holds/${holdCode}/resume`);
      const payload = res.data.cart_payload;
      if (Array.isArray(payload)) setCart(payload);
      setCustomerName(res.data.customer_name || 'Walk-in Customer');
      setCustomerId(null);
      setShowHolds(false);
      toast.success('Bill resumed');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to resume bill');
    }
  };

  /*  delete hold  */
  const deleteHold = async (holdCode) => {
    if (!window.confirm('Delete this held bill?')) return;
    try {
      await api.delete(`/erp/pos/holds/${holdCode}`);
      setHolds(prev => prev.filter(h => h.hold_code !== holdCode));
      toast.success('Hold deleted');
      loadOverview();
    } catch {
      toast.error('Failed to delete hold');
    }
  };

  /*  split payment helpers  */
  const addSplitRow = () => setSplitPayments(prev => [...prev, { method: 'cash', amount: '' }]);
  const updateSplitRow = (idx, field, val) => setSplitPayments(prev => prev.map((r, i) => i === idx ? { ...r, [field]: val } : r));
  const removeSplitRow = (idx) => setSplitPayments(prev => prev.filter((_, i) => i !== idx));

  const splitTotal = splitPayments.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
  const splitValid = Math.abs(splitTotal - grandFinal) < 0.01;

  /*  change due  */
  const amountPaid  = parseFloat(amountEntered) || 0;
  const changeDue   = amountPaid - grandFinal;

  const openYoupiPosQr = async (overrideAmount = null) => {
    const targetAmount = overrideAmount != null && Number(overrideAmount) > 0 ? Number(overrideAmount) : grandFinal;
    if ((!cart.length && !overrideAmount) || targetAmount <= 0) return toast.error('Add items to cart before generating UPI QR');
    setYoupiStarting(true);
    try {
      const r = await api.post('/youpi/pos/initiate', {
        amount: targetAmount,
        source: 'web_pos',
        method: 'UPI',
        customer_name: customerName || 'Walk-in Customer',
        customer_phone: customerPhone || null,
      });
      setYoupiPosModal({ open: true, session: r.data.session });
      setCfdMode('upi_qr');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not generate YouPI-PG UPI QR');
    } finally {
      setYoupiStarting(false);
    }
  };

  // Push live state to Web POS Customer Facing Display (/pos/customer-display)
  useEffect(() => {
    pushCfdState({
      cart,
      totals: { rawSubtotal: subtotal, totalDiscount: discountTotal, netPayable: grandFinal },
      customer: { name: customerName || 'Walk-in Customer', phone: customerPhone || '' },
      paymentMethod,
      splitPayments,
      youpiSession: youpiPosModal.session || null,
      completedSale: cfdDone,
      touchEnabled: cfdTouch,
      forcedMode: cfdMode,
      promoMessage: cfdPromo,
      soundEnabled: true,
    });
  }, [cart, subtotal, discountTotal, grandFinal, customerName, customerPhone, paymentMethod, splitPayments, youpiPosModal.session, cfdDone, cfdTouch, cfdMode, cfdPromo]);

  // Receive touch actions from Web POS Customer Display
  useEffect(() => {
    return subscribeCfdCustomerActions((action) => {
      if (action?.type === 'ADD_TO_CART' && action.product && cfdTouch) {
        addToCart(action.product);
        toast.success(`Customer added "${action.product.title}" from Display!`);
      } else if (action?.type === 'UPDATE_QTY' && cfdTouch) {
        setCart((prev) => prev.map((it) => (it.inventory_item_id === action.key ? { ...it, quantity: Math.max(0, Number(it.quantity || 1) + Number(action.delta || 0)) } : it)).filter((it) => it.quantity > 0));
      } else if (action?.type === 'REMOVE_ITEM' && cfdTouch) {
        setCart((prev) => prev.filter((it) => it.inventory_item_id !== action.key));
      } else if (action?.type === 'REQUEST_STATE') {
        pushCfdState({
          cart,
          totals: { rawSubtotal: subtotal, totalDiscount: discountTotal, netPayable: grandFinal },
          customer: { name: customerName || 'Walk-in Customer', phone: customerPhone || '' },
          paymentMethod,
          splitPayments,
          youpiSession: youpiPosModal.session || null,
          completedSale: cfdDone,
          touchEnabled: cfdTouch,
          forcedMode: cfdMode,
          promoMessage: cfdPromo,
          soundEnabled: true,
        });
      } else if (action?.type === 'SELECT_PAYMENT') {
        if (action.method === 'split') setIsSplitMode(true);
        else {
          setIsSplitMode(false);
          setPaymentMethod(action.method);
          if (action.method === 'upi' && grandFinal > 0 && !youpiPosModal.open) {
            openYoupiPosQr(grandFinal);
          }
        }
        toast(`Customer selected ${String(action.method).toUpperCase()}`);
      } else if (action?.type === 'CANCEL_PAYMENT') {
        const sid = action.sessionId || youpiPosModal.session?.sessionId;
        if (sid) api.post(`/youpi/sessions/${encodeURIComponent(sid)}/cancel`).catch(() => {});
        setYoupiPosModal({ open: false, session: null });
        setCfdMode('auto');
        toast('Customer cancelled payment on Display');
      } else if (action?.type === 'CANCEL_ORDER') {
        const sid = action.sessionId || youpiPosModal.session?.sessionId;
        if (sid) api.post(`/youpi/sessions/${encodeURIComponent(sid)}/cancel`).catch(() => {});
        setYoupiPosModal({ open: false, session: null });
        setCart([]);
        setIsSplitMode(false);
        setPaymentMethod('cash');
        setCfdDone(null);
        setCfdMode('auto');
        toast('Customer cleared order & returned to main Display');
      } else if (action?.type === 'REGENERATE_UPI') {
        const sid = youpiPosModal.session?.sessionId;
        if (sid) api.post(`/youpi/sessions/${encodeURIComponent(sid)}/cancel`).catch(() => {});
        const amt = Number(action.amount) > 0 ? Number(action.amount) : grandFinal;
        if (amt > 0) openYoupiPosQr(amt);
      } else if (action?.type === 'CALL_STAFF') {
        playCfdChime('alert');
        toast('🔔 Customer requested assistance on Display!', { duration: 5000 });
      } else if (action?.type === 'PAYMENT_DONE' && action.sessionId) {
        api.post(`/youpi/sessions/${encodeURIComponent(action.sessionId)}/payment-done`).then((r) => setYoupiPosModal((p) => ({ ...p, session: r.data }))).catch(() => {});
      } else if (action?.type === 'SUBMIT_UTR' && action.sessionId && action.utr) {
        api.post(`/youpi/sessions/${encodeURIComponent(action.sessionId)}/submit-utr`, { utr: action.utr }).then((r) => { setYoupiPosModal((p) => ({ ...p, session: r.data })); toast.success(`Customer submitted UTR: ${action.utr}`); }).catch(() => {});
      } else if (action?.type === 'RESET_THANK_YOU') {
        setCfdDone(null);
        setCfdMode('auto');
      }
    });
  }, [cfdTouch, cart, subtotal, discountTotal, grandFinal, customerName, customerPhone, paymentMethod, splitPayments, youpiPosModal.open, youpiPosModal.session, cfdDone, cfdMode, cfdPromo]);

  const openWebCustomerDisplay = () => {
    window.open('/pos/customer-display', 'SRC_CUSTOMER_DISPLAY', 'width=1280,height=760');
    toast.success('Customer Display opened — drag to HDMI / USB monitor & press F11!');
  };

  const manualPaymentOkWeb = async () => {
    if (youpiPosModal.session?.sessionId) {
      await api.post(`/youpi/pos/${encodeURIComponent(youpiPosModal.session.sessionId)}/confirm-counter`, {
        decision: 'verified', note: 'Manual Payment Collected (OK) at Web POS',
      }).catch(() => {});
    }
    setAmountEntered(String(grandFinal));
    setYoupiPosModal({ open: false, session: null });
    playCfdChime('success');
    setCfdDone({ total: grandFinal, payment_method: paymentMethod, bill_no: `WEB-${Date.now().toString(36).toUpperCase()}` });
    toast.success('Payment marked collected (OK)! Completing bill...');
    completeSale();
  };

  /*  complete sale  */
  const completeSale = async () => {
    if (!cart.length) return toast.error('Cart is empty');
    if (isSplitMode && !splitValid) return toast.error(`Split total ${splitTotal.toFixed(2)} does not match grand total ${grandFinal.toFixed(2)}`);
    setSaving(true);
    try {
      const res = await api.post('/erp/pos/sale', {
        items: cart.map(i => ({
          inventory_item_id: i.inventory_item_id,
          title: i.title,
          sku: i.sku,
          quantity: i.quantity,
          unit_price: i.unit_price,
          tax_amount: (i.line_total * (i.gst_rate || 0)) / 100,
          discount_amount: i.discount || 0,
          line_total: i.line_total,
        })),
        payment_method: paymentMethod,
        split_payment: isSplitMode ? splitPayments : [],
        customer_id: customerId || null,
        discount_amount: discountTotal,
        tax_amount: taxTotal,
        round_off: roundOff,
        total: grandFinal,
        employee_verification: verifiedEmp ? {
          employee_id: verifiedEmp.employee_id,
          card_id: verifiedEmp.card_id || null,
          verification_method: verifiedEmp.verification_method,
          verification_ref: verifiedEmp.verification_ref,
          cashier_confirmed_identity: Boolean(verifiedEmp.cashier_confirmed_identity),
        } : null,
      });
      /* play success beep */
      try { new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAA==').play(); } catch {}
      const saleData = { ...res.data, items: cart, employee_privilege: verifiedEmp, employee_discount_amount: empDiscAmt };
      setCompletedSale(saleData);
      setCart([]);
      setVerifiedEmp(null);
      setEmpDiscountCalc(null);
      setAmountEntered('');
      toast.success(`Sale completed: ${res.data.bill_no}`);
      loadOverview();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Sale failed');
    } finally { setSaving(false); }
  };

  /*  fmt  */
  const fmt = (n) => '' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  /*  RENDER  */
  return (
    <div style={{ fontFamily: 'inherit', color: '#111827', position: 'relative' }}>

      {/* Print styles */}
      <style>{PRINT_STYLE}</style>

      {/* Shift info bar */}
      <div style={{ background: '#fff', borderRadius: 12, border: '1px solid #f3f4f6', padding: '10px 16px', marginBottom: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 12 }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#22c55e' }} />
          <span style={{ fontWeight: 600, color: '#374151' }}>Shift #{activeShift.id}</span>
          <span style={{ color: '#6b7280' }}>Opened: {activeShift.opened_at ? new Date(activeShift.opened_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
          <span style={{ color: '#6b7280' }}>Opening Cash: {Number(activeShift.opening_cash || 0).toFixed(0)}</span>
          {activeShift.bill_count !== undefined && <span style={{ color: '#6b7280' }}>Bills: <strong style={{ color: '#111827' }}>{activeShift.bill_count}</strong></span>}
          {activeShift.running_total !== undefined && <span style={{ color: '#c9a96e', fontWeight: 700 }}>{Number(activeShift.running_total).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>}
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button onClick={() => setPosSection('employee_id')}
            style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 8, border: 'none', background: '#112239', cursor: 'pointer', fontSize: 12, fontWeight: 700, color: '#E6D5BE' }}>
            <Users size={12} /> EMPLOYEE & ID MANAGEMENT
          </button>
          <button onClick={() => { setShowShiftHistory(true); loadShiftHistory(); }}
            style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 8, border: '1.5px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 12, color: '#374151' }}>
            <History size={12} /> History
          </button>
          <button onClick={() => setShowCloseShift(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 12px', borderRadius: 8, border: 'none', background: '#fef2f2', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: '#ef4444' }}>
            <LogOut size={12} /> Close Shift
          </button>
        </div>
      </div>

      {/* Shift history modal */}
      {showShiftHistory && <ShiftHistoryModal />}

      {/* Close shift modal */}
      {showCloseShift && <CloseShiftModal />}

      {/*  Holds modal  */}
      {showHolds && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          onClick={() => setShowHolds(false)}>
          <div style={{ background: '#fff', borderRadius: 16, padding: 24, width: 480, maxHeight: '70vh', overflowY: 'auto' }}
            onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <span style={{ fontWeight: 700, fontSize: 15 }}>Held Bills</span>
              <button onClick={() => setShowHolds(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={18} /></button>
            </div>
            {holds.length === 0
              ? <p style={{ color: '#9ca3af', fontSize: 13, textAlign: 'center', padding: 24 }}>No held bills</p>
              : holds.map(h => (
                <div key={h.hold_code} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid #f3f4f6' }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{h.hold_code}</div>
                    <div style={{ fontSize: 11, color: '#6b7280' }}>{h.customer_name}  {fmt(h.total)}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button onClick={() => resumeHold(h.hold_code)} style={{ padding: '5px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600, border: 'none', cursor: 'pointer', background: '#fff7ed', color: '#c9a96e' }}>Resume</button>
                    <button onClick={() => deleteHold(h.hold_code)} style={{ padding: '5px 10px', borderRadius: 8, fontSize: 12, border: 'none', cursor: 'pointer', background: '#fef2f2', color: '#f87171' }}><Trash2 size={12} /></button>
                  </div>
                </div>
              ))
            }
          </div>
        </div>
      )}

      {/*  Completed sale invoice overlay  */}
      {completedSale && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div id="pos-invoice" style={{ background: '#fff', borderRadius: 16, padding: 28, width: 360, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 20px 60px rgba(0,0,0,0.25)' }}>
            <div style={{ textAlign: 'center', marginBottom: 16 }}>
              <div style={{ fontWeight: 800, fontSize: 17, color: '#111827' }}>Shri Ram Clothings</div>
              <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2 }}>Tax Invoice</div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#6b7280', marginBottom: 12 }}>
              <span>Bill #: <strong style={{ color: '#111827' }}>{completedSale.bill_no}</strong></span>
              <span>{new Date().toLocaleDateString('en-IN')}</span>
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginBottom: 12 }}>
              <thead>
                <tr style={{ borderBottom: '1.5px solid #e5e7eb' }}>
                  <th style={{ textAlign: 'left', padding: '4px 0', color: '#6b7280', fontWeight: 600 }}>Item</th>
                  <th style={{ textAlign: 'right', padding: '4px 0', color: '#6b7280', fontWeight: 600 }}>Qty</th>
                  <th style={{ textAlign: 'right', padding: '4px 0', color: '#6b7280', fontWeight: 600 }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {(completedSale.items || []).map((item, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #f9fafb' }}>
                    <td style={{ padding: '5px 0' }}>{item.title}</td>
                    <td style={{ textAlign: 'right', padding: '5px 0' }}>{item.quantity}</td>
                    <td style={{ textAlign: 'right', padding: '5px 0' }}>{fmt(item.line_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ borderTop: '1.5px solid #e5e7eb', paddingTop: 10, fontSize: 13 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6b7280', marginBottom: 4 }}>
                <span>Subtotal</span><span>{fmt(completedSale.items?.reduce((s,i) => s + Number(i.unit_price || 0) * Number(i.quantity || 1), 0))}</span>
              </div>
              {Number(completedSale.sale?.employee_discount_amount || completedSale.employee_discount_amount || 0) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#16a34a', fontWeight: 700, marginBottom: 4 }}>
                  <span>Employee Privilege ({completedSale.sale?.employee_discount_percent || 20}%) {completedSale.sale?.employee_benefit_code ? `[${completedSale.sale.employee_benefit_code}]` : ''}</span>
                  <span>-{fmt(completedSale.sale?.employee_discount_amount || completedSale.employee_discount_amount)}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 15, marginTop: 8 }}>
                <span>Grand Total</span><span style={{ color: '#c9a96e' }}>{fmt(completedSale.sale?.total || completedSale.total)}</span>
              </div>
            </div>
            <div style={{ marginTop: 16, display: 'flex', gap: 10 }}>
              <button onClick={() => window.print()} style={{ flex: 1, padding: '9px 0', borderRadius: 10, border: 'none', cursor: 'pointer', background: '#c9a96e', color: '#fff', fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Printer size={14} /> Print Invoice
              </button>
              <button onClick={() => setCompletedSale(null)} style={{ flex: 1, padding: '9px 0', borderRadius: 10, border: '1.5px solid #e5e7eb', cursor: 'pointer', background: '#fff', color: '#374151', fontWeight: 600, fontSize: 13 }}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/*  MAIN LAYOUT  */}
      {customerModalOpen && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 250, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: '#fff', borderRadius: 18, padding: 24, width: 420, maxWidth: 'calc(100% - 32px)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#111827' }}>Create new customer</div>
                <div style={{ fontSize: 12, color: '#6b7280' }}>Add a customer to the POS billing flow.</div>
              </div>
              <button onClick={() => setCustomerModalOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af' }}><X size={18} /></button>
            </div>
            <div style={{ display: 'grid', gap: 12 }}>
              {['name', 'phone', 'email'].map((field) => (
                <div key={field}>
                  <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5, textTransform: 'capitalize' }}>{field}</label>
                  <input
                    value={newCustomer[field]}
                    onChange={(e) => setNewCustomer((prev) => ({ ...prev, [field]: e.target.value }))}
                    style={inp}
                    placeholder={field === 'phone' ? 'Mobile number' : field === 'email' ? 'Email address' : 'Full name'}
                  />
                </div>
              ))}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button onClick={() => setCustomerModalOpen(false)} style={{ padding: '10px 16px', borderRadius: 10, border: '1px solid #e5e7eb', background: '#fff', color: '#374151', cursor: 'pointer' }}>Cancel</button>
                <button onClick={createCustomer} disabled={saving} style={{ padding: '10px 16px', borderRadius: 10, border: 'none', background: '#c9a96e', color: '#fff', cursor: 'pointer' }}>
                  {saving ? 'Saving' : 'Create customer'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 16, alignItems: 'start' }}>

        {/*  LEFT PANEL  */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

          {/*  Search  */}
          <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', padding: 16, display: 'grid', gap: 14 }}>
            <div style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.08em' }}>Customer</div>
                  <div style={{ marginTop: 4, fontSize: 15, fontWeight: 700, color: '#111827' }}>{customerName}</div>
                  {customerPhone && <div style={{ fontSize: 12, color: '#6b7280' }}>{customerPhone}</div>}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button onClick={() => setShowCustomerMenu((prev) => !prev)}
                    style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid #e5e7eb', background: '#fff', color: '#374151', cursor: 'pointer', fontSize: 13 }}>
                    {customerId ? 'Change customer' : 'Select customer'}
                  </button>
                  <button onClick={() => { setCustomerModalOpen(true); setShowCustomerMenu(false); }}
                    style={{ padding: '8px 14px', borderRadius: 10, border: 'none', background: '#c9a96e', color: '#fff', cursor: 'pointer', fontSize: 13 }}>
                    New customer
                  </button>
                  {customerId && (
                    <button onClick={resetCustomer}
                      style={{ padding: '8px 14px', borderRadius: 10, border: '1px solid #e5e7eb', background: '#fff', color: '#ef4444', cursor: 'pointer', fontSize: 13 }}>
                      Clear
                    </button>
                  )}
                  <button
                    onClick={() => setVerifyEmpOpen(true)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 10, border: 'none', background: verifiedEmp ? '#15803d' : '#112239', color: '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 700 }}>
                    <BadgePercent size={14} color="#E6D5BE" />
                    {verifiedEmp ? `Employee Verified (${verifiedEmp.discount_percent}% OFF)` : 'EMPLOYEE DISCOUNT / VERIFY EMPLOYEE'}
                  </button>
                </div>
              </div>
              {verifiedEmp && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderRadius: 10, background: '#f0fdf4', border: '1px solid #86efac', fontSize: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {verifiedEmp.employee?.photo_url && <img src={verifiedEmp.employee.photo_url} alt="" style={{ width: 34, height: 34, borderRadius: 8, objectFit: 'cover' }} />}
                    <div>
                      <strong style={{ color: '#14532d' }}>{verifiedEmp.employee?.name}</strong> ({verifiedEmp.employee?.employee_code}) · {verifiedEmp.employee?.department}
                      <div style={{ fontSize: 11, color: '#166534' }}>Flat {verifiedEmp.discount_percent}% Employee Privilege Discount active</div>
                    </div>
                  </div>
                  <button onClick={() => { setVerifiedEmp(null); setEmpDiscountCalc(null); }} style={{ border: 'none', background: 'none', color: '#dc2626', fontWeight: 700, cursor: 'pointer', fontSize: 11 }}>
                    Remove
                  </button>
                </div>
              )}
              <PosEmployeeVerifyModal open={verifyEmpOpen} onClose={() => setVerifyEmpOpen(false)} onVerified={(v) => setVerifiedEmp(v)} />

              {showCustomerMenu && (
                <div style={{ border: '1px solid #e5e7eb', borderRadius: 12, background: '#fff', padding: 12 }}>
                  <input
                    value={customerQuery}
                    onChange={(e) => setCustomerQuery(e.target.value)}
                    placeholder="Search recent customers..."
                    style={{ ...inp, marginBottom: 10 }}
                  />
                  {visibleCustomers.length === 0 ? (
                    <div style={{ fontSize: 13, color: '#9ca3af', padding: 12 }}>No matching customers.</div>
                  ) : (
                    <div style={{ display: 'grid', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
                      {visibleCustomers.map((customer) => (
                        <button key={customer.id} onClick={() => selectCustomer(customer)}
                          style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10, border: '1px solid #f3f4f6', background: '#f9fafb', cursor: 'pointer', textAlign: 'left' }}>
                          <div>
                            <div style={{ fontWeight: 600, color: '#111827' }}>{customer.name}</div>
                            <div style={{ fontSize: 11, color: '#6b7280' }}>{customer.phone || customer.email || 'No phone/email'}</div>
                          </div>
                          <div style={{ fontSize: 11, color: '#4b5563' }}>{customer.customer_code || 'NA'}</div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            <div style={{ position: 'relative' }}>
              <ScanLine size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af', pointerEvents: 'none' }} />
              <input
                ref={searchRef}
                value={search}
                onChange={handleSearchChange}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search by name, SKU or scan barcode (Enter)"
                style={{ ...inp, paddingLeft: 34, paddingRight: search ? 30 : 10 }}
              />
              {search && (
                <button onClick={() => { setSearch(''); setShowDropdown(false); setSearchResults([]); }}
                  style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#9ca3af', display: 'flex' }}>
                  <X size={13} />
                </button>
              )}
            </div>
            {/* Search results dropdown */}
            {showDropdown && searchResults.length > 0 && (
              <div style={{ marginTop: 6, border: '1px solid #e5e7eb', borderRadius: 10, overflow: 'hidden', background: '#fff', boxShadow: '0 4px 20px rgba(0,0,0,0.08)' }}>
                {searchResults.map(p => (
                  <button key={p.id} onClick={() => addToCart(p)}
                    style={{ width: '100%', padding: '10px 14px', border: 'none', borderBottom: '1px solid #f9fafb', background: 'transparent', cursor: 'pointer', textAlign: 'left', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#fff7ed'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13, color: '#111827' }}>{p.title || p.name}</div>
                      <div style={{ fontSize: 11, color: '#9ca3af' }}>SKU: {p.sku || ''} ?? Stock: {p.stock ?? ''}</div>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 14, color: '#c9a96e', whiteSpace: 'nowrap' }}>{fmt(p.selling_price || p.price || p.unit_price)}</div>
                  </button>
                ))}
              </div>
            )}
            {showDropdown && !searching && searchResults.length === 0 && search.length > 0 && (
              <div style={{ marginTop: 6, padding: '10px 14px', fontSize: 13, color: '#9ca3af', border: '1px solid #e5e7eb', borderRadius: 10, background: '#fff' }}>No products found</div>
            )}
          </div>

          {/*  Cart  */}
          <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
                <ShoppingCart size={16} style={{ color: '#c9a96e' }} /> Cart
                {cart.length > 0 && <span style={{ background: '#c9a96e', color: '#fff', borderRadius: 100, fontSize: 11, fontWeight: 700, padding: '1px 7px' }}>{cart.length}</span>}
              </div>
              {cart.length > 0 && (
                <button onClick={() => { if (window.confirm('Clear cart?')) setCart([]); }}
                  style={{ fontSize: 11, color: '#f87171', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Trash2 size={12} /> Clear All
                </button>
              )}
            </div>

            {cart.length === 0
              ? <div style={{ padding: 40, textAlign: 'center', color: '#d1d5db', fontSize: 13 }}>
                  <ShoppingCart size={32} style={{ margin: '0 auto 10px', opacity: 0.4 }} />
                  <div>Search or scan a product to add it to the cart</div>
                </div>
              : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        {['Product', 'Qty', 'Unit Price', 'Discount', 'Line Total', ''].map(h => (
                          <th key={h} style={{ textAlign: 'left', padding: '8px 12px', fontSize: 11, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {cart.map(item => (
                        <tr key={item.id} style={{ borderTop: '1px solid #f9fafb' }}>
                          <td style={{ padding: '8px 12px', maxWidth: 160 }}>
                            <div style={{ fontWeight: 600, color: '#111827', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.title}</div>
                            <div style={{ fontSize: 10, color: '#9ca3af' }}>{item.sku}</div>
                          </td>
                          <td style={{ padding: '8px 8px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                              <button onClick={() => updateCart(item.id, 'quantity', Math.max(1, item.quantity - 1))}
                                style={{ width: 22, height: 22, borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6b7280' }}><Minus size={10} /></button>
                              <input type="number" min={1} value={item.quantity}
                                onChange={e => updateCart(item.id, 'quantity', Math.max(1, parseInt(e.target.value) || 1))}
                                style={{ width: 40, textAlign: 'center', padding: '3px 4px', fontSize: 12, border: '1px solid #e5e7eb', borderRadius: 6, outline: 'none' }} />
                              <button onClick={() => updateCart(item.id, 'quantity', item.quantity + 1)}
                                style={{ width: 22, height: 22, borderRadius: 6, border: '1px solid #e5e7eb', background: '#fff', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#6b7280' }}><Plus size={10} /></button>
                            </div>
                          </td>
                          <td style={{ padding: '8px 8px' }}>
                            <input type="number" min={0} value={item.unit_price}
                              onChange={e => updateCart(item.id, 'unit_price', parseFloat(e.target.value) || 0)}
                              style={{ width: 80, padding: '4px 6px', fontSize: 12, border: '1px solid #e5e7eb', borderRadius: 6, outline: 'none' }} />
                          </td>
                          <td style={{ padding: '8px 8px' }}>
                            <input type="number" min={0} value={item.discount}
                              onChange={e => updateCart(item.id, 'discount', parseFloat(e.target.value) || 0)}
                              style={{ width: 70, padding: '4px 6px', fontSize: 12, border: '1px solid #e5e7eb', borderRadius: 6, outline: 'none' }} />
                          </td>
                          <td style={{ padding: '8px 12px', fontWeight: 700, whiteSpace: 'nowrap' }}>{fmt(item.line_total)}</td>
                          <td style={{ padding: '8px 8px' }}>
                            <button onClick={() => removeFromCart(item.id)} style={{ width: 26, height: 26, borderRadius: 7, border: 'none', cursor: 'pointer', background: '#fef2f2', color: '#f87171', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <X size={12} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            }

            {/* Cart totals */}
            {cart.length > 0 && (
              <div style={{ padding: '12px 16px', borderTop: '1.5px solid #f3f4f6', background: '#fafafa' }}>
                <div style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6b7280' }}><span>Subtotal</span><span>{fmt(subtotal)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6b7280' }}><span>Discount</span><span style={{ color: '#22c55e' }}>-{fmt(discountTotal)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6b7280' }}><span>Tax (GST)</span><span>{fmt(taxTotal)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#6b7280' }}><span>Round Off</span><span>{fmt(roundOff)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 16, marginTop: 6, paddingTop: 8, borderTop: '1.5px solid #e5e7eb', color: '#111827' }}>
                    <span>Grand Total</span><span style={{ color: '#c9a96e' }}>{fmt(grandFinal)}</span>
                  </div>
                </div>
                {/* Hold / Resume buttons */}
                <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                  <button onClick={holdBill} style={{ flex: 1, padding: '9px 0', borderRadius: 10, border: '1.5px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600, color: '#374151', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    <Clock size={14} /> Hold Bill
                  </button>
                  <button onClick={loadHolds} style={{ flex: 1, padding: '9px 0', borderRadius: 10, border: '1.5px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600, color: '#374151', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    <RotateCcw size={14} /> Resume Bill
                  </button>
                </div>
              </div>
            )}
            {cart.length === 0 && (
              <div style={{ padding: '10px 16px 14px', borderTop: '1px solid #f3f4f6' }}>
                <button onClick={loadHolds} style={{ width: '100%', padding: '9px 0', borderRadius: 10, border: '1.5px solid #e5e7eb', background: '#fff', cursor: 'pointer', fontSize: 13, fontWeight: 600, color: '#374151', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <RotateCcw size={14} /> Resume Held Bill
                </button>
              </div>
            )}
          </div>

          {/*  Recent Sales  */}
          <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #f3f4f6', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Recent Sales</div>
              <div style={{ display: 'flex', gap: 10, fontSize: 12 }}>
                <span style={{ color: '#6b7280' }}>Today: <strong style={{ color: '#111827' }}>{overview?.metrics?.bills_today ?? ''}</strong> bills</span>
                <span style={{ color: '#6b7280' }}>On hold: <strong style={{ color: '#c9a96e' }}>{overview?.metrics?.hold_count ?? ''}</strong></span>
              </div>
            </div>
            {(!overview?.recent_sales || overview.recent_sales.length === 0)
              ? <div style={{ padding: 24, textAlign: 'center', color: '#d1d5db', fontSize: 13 }}>No sales yet today</div>
              : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                    <thead>
                      <tr style={{ background: '#f9fafb' }}>
                        {['Bill #', 'Time', 'Items', 'Payment', 'Total', 'Status'].map(h => (
                          <th key={h} style={{ textAlign: 'left', padding: '7px 12px', fontSize: 10, fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(overview.recent_sales || []).slice(0, 8).map((sale, idx) => (
                        <tr key={sale.id || idx} style={{ borderTop: '1px solid #f9fafb' }}>
                          <td style={{ padding: '7px 12px', fontWeight: 600 }}>{sale.bill_no || ''}</td>
                          <td style={{ padding: '7px 12px', color: '#6b7280' }}>{sale.created_at ? new Date(sale.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : ''}</td>
                          <td style={{ padding: '7px 12px', color: '#6b7280' }}>{sale.item_count ?? ''}</td>
                          <td style={{ padding: '7px 12px', color: '#6b7280', textTransform: 'capitalize' }}>{sale.payment_method || ''}</td>
                          <td style={{ padding: '7px 12px', fontWeight: 700 }}>{fmt(sale.total)}</td>
                          <td style={{ padding: '7px 12px' }}>
                            <span style={{ padding: '2px 8px', borderRadius: 100, fontSize: 10, fontWeight: 600, background: sale.status === 'completed' ? '#dcfce7' : '#fef9c3', color: sale.status === 'completed' ? '#166534' : '#854d0e' }}>
                              {sale.status || 'completed'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            }
          </div>

        </div>{/* end LEFT PANEL */}

        {/*  RIGHT PANEL  PAYMENT  */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, position: 'sticky', top: 0 }}>

          <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', padding: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 14 }}>Payment</div>

            {/* Grand total display */}
            <div style={{ background: 'linear-gradient(135deg,#fff7ed,#ffedd5)', borderRadius: 12, padding: '14px 16px', marginBottom: 14, textAlign: 'center' }}>
              <div style={{ fontSize: 11, color: '#9ca3af', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>Grand Total</div>
              <div style={{ fontSize: 28, fontWeight: 900, color: '#c9a96e' }}>{fmt(grandFinal)}</div>
              {cart.length > 0 && <div style={{ fontSize: 11, color: '#6b7280', marginTop: 4 }}>{cart.length} item{cart.length !== 1 ? 's' : ''} in cart</div>}
            </div>

            {/* Payment method buttons */}
            {!isSplitMode && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
                {PAYMENT_METHODS.map(({ key, label, Icon }) => (
                  <button key={key} onClick={() => setPaymentMethod(key)}
                    style={{ padding: '9px 6px', borderRadius: 10, border: `1.5px solid ${paymentMethod === key ? '#c9a96e' : '#e5e7eb'}`, background: paymentMethod === key ? '#fff7ed' : '#fff', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: paymentMethod === key ? '#c9a96e' : '#374151', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, transition: 'all 0.15s' }}>
                    <Icon size={13} /> {label}
                  </button>
                ))}
              </div>
            )}

            {/* Split payment toggle */}
            <button onClick={() => setIsSplitMode(m => !m)}
              style={{ width: '100%', padding: '8px 12px', borderRadius: 10, border: '1.5px solid #e5e7eb', background: isSplitMode ? '#f0fdf4' : '#f9fafb', cursor: 'pointer', fontSize: 12, fontWeight: 600, color: isSplitMode ? '#16a34a' : '#374151', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {isSplitMode ? <CheckCircle2 size={14} style={{ color: '#16a34a' }} /> : <ChevronDown size={14} />}
                Split Payment
              </span>
              {isSplitMode ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>

            {/* Split payment rows */}
            {isSplitMode && (
              <div style={{ marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {splitPayments.map((row, idx) => (
                  <div key={idx} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                    <select value={row.method} onChange={e => updateSplitRow(idx, 'method', e.target.value)}
                      style={{ flex: 1, ...inp, padding: '6px 8px' }}>
                      {PAYMENT_METHODS.map(m => <option key={m.key} value={m.key}>{m.label}</option>)}
                    </select>
                    <input type="number" min={0} placeholder="0" value={row.amount}
                      onChange={e => updateSplitRow(idx, 'amount', e.target.value)}
                      style={{ width: 80, ...inp, padding: '6px 8px' }} />
                    {splitPayments.length > 1 && (
                      <button onClick={() => removeSplitRow(idx)} style={{ width: 26, height: 26, borderRadius: 7, border: 'none', cursor: 'pointer', background: '#fef2f2', color: '#f87171', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <X size={11} />
                      </button>
                    )}
                  </div>
                ))}
                <button onClick={addSplitRow} style={{ width: '100%', padding: '6px 0', borderRadius: 8, border: '1.5px dashed #e5e7eb', background: 'transparent', cursor: 'pointer', fontSize: 12, color: '#9ca3af', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
                  <Plus size={12} /> Add method
                </button>
                <div style={{ fontSize: 12, textAlign: 'right', color: splitValid ? '#16a34a' : '#f87171', fontWeight: 600 }}>
                  Entered: {fmt(splitTotal)} {splitValid ? '' : `(need ${fmt(grandFinal)})`}
                </div>
              </div>
            )}

            {/* Amount entered / change */}
            {!isSplitMode && paymentMethod === 'upi' && (
              <div style={{ marginBottom: 14, padding: 12, borderRadius: 12, background: '#faf9f6', border: '1.5px solid #c9a96e' }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: '#1a1a18', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.06em', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <QrCode size={14} color="#c9a96e" /> Direct UPI (YouPI-PG)
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  <button
                    type="button"
                    onClick={openYoupiPosQr}
                    disabled={youpiStarting || !cart.length}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 9, border: 'none', cursor: youpiStarting || !cart.length ? 'not-allowed' : 'pointer', background: '#1a1a18', color: '#c9a96e', fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    <QrCode size={14} /> {youpiStarting ? 'Generating QR...' : `Show Live UPI QR (${fmt(grandFinal)})`}
                  </button>
                  <button
                    type="button"
                    onClick={manualPaymentOkWeb}
                    disabled={!cart.length}
                    style={{ width: '100%', padding: '9px 12px', borderRadius: 9, border: 'none', cursor: !cart.length ? 'not-allowed' : 'pointer', background: '#16a34a', color: '#fff', fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    <CheckCircle2 size={14} /> Manual Payment Collected (OK)
                  </button>
                </div>
              </div>
            )}

            {/* Customer Display Dock (HDMI / USB Multi-Monitor) */}
            <div style={{ marginBottom: 14, padding: 10, borderRadius: 11, background: '#1a1a18', color: '#faf9f6', border: '1.5px solid #c9a96e', display: 'flex', flexDirection: 'column', gap: 7 }}>
              <button type="button" onClick={openWebCustomerDisplay}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: 'none', background: '#c9a96e', color: '#1a1a18', fontWeight: 800, fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Monitor size={14} /> Launch Customer Display (2nd Screen)
              </button>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer' }}>
                  <input type="checkbox" checked={cfdTouch} onChange={(e) => setCfdTouch(e.target.checked)} /> Touch Self-Shop
                </label>
                <div style={{ display: 'flex', gap: 4 }}>
                  {[['auto', 'Auto'], ['catalogue', 'Shop'], ['pay', 'QR']].map(([k, lbl]) => (
                    <button key={k} type="button" onClick={() => setCfdMode(k)}
                      style={{ padding: '2px 7px', borderRadius: 5, border: '1px solid #c9a96e', background: cfdMode === k ? '#c9a96e' : 'transparent', color: cfdMode === k ? '#1a1a18' : '#faf9f6', fontSize: 10, fontWeight: 700, cursor: 'pointer' }}>{lbl}</button>
                  ))}
                </div>
              </div>
              <input value={cfdPromo} onChange={(e) => setCfdPromo(e.target.value)} placeholder="Customer banner offer..." style={{ width: '100%', padding: '5px 8px', borderRadius: 6, border: '1px solid rgba(201,169,110,0.35)', background: '#11110f', color: '#c9a96e', fontSize: 11, boxSizing: 'border-box' }} />
            </div>

            {!isSplitMode && (
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 11, fontWeight: 600, color: '#6b7280', display: 'block', marginBottom: 5 }}>Amount Received ()</label>
                <input
                  type="number"
                  min={0}
                  placeholder={`Min ${fmt(grandFinal)}`}
                  value={amountEntered}
                  onChange={e => setAmountEntered(e.target.value)}
                  style={{ ...inp }}
                />
                {amountEntered !== '' && (
                  <div style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, background: changeDue >= 0 ? '#f0fdf4' : '#fef2f2', display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 600 }}>
                    <span style={{ color: '#6b7280' }}>{changeDue >= 0 ? 'Change Due' : 'Balance Due'}</span>
                    <span style={{ color: changeDue >= 0 ? '#16a34a' : '#ef4444' }}>{fmt(Math.abs(changeDue))}</span>
                  </div>
                )}
              </div>
            )}

            {/* Complete sale button */}
            <button
              onClick={completeSale}
              disabled={saving || !cart.length || (isSplitMode && !splitValid)}
              style={{ width: '100%', padding: '13px 0', borderRadius: 12, border: 'none', cursor: saving || !cart.length ? 'not-allowed' : 'pointer', background: saving || !cart.length ? '#f3f4f6' : '#c9a96e', color: saving || !cart.length ? '#9ca3af' : '#fff', fontSize: 15, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, transition: 'background 0.15s' }}>
              {saving ? 'Processing' : <><CheckCircle2 size={17} /> Complete Sale</>}
            </button>
          </div>

          {/* Quick stats card */}
          {overview?.metrics && (
            <div style={{ background: '#fff', borderRadius: 14, border: '1px solid #e5e7eb', padding: 16 }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10 }}>Today's Summary</div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div style={{ padding: '10px 12px', borderRadius: 10, background: '#fff7ed', textAlign: 'center' }}>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#c9a96e' }}>{overview.metrics.bills_today || 0}</div>
                  <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>Bills Today</div>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: 10, background: '#f0fdf4', textAlign: 'center' }}>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#16a34a' }}>{fmt(overview.metrics.sales_today)}</div>
                  <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>Sales Today</div>
                </div>
                <div style={{ padding: '10px 12px', borderRadius: 10, background: '#fffbeb', textAlign: 'center', gridColumn: '1/-1' }}>
                  <div style={{ fontSize: 20, fontWeight: 800, color: '#d97706' }}>{overview.metrics.hold_count || 0}</div>
                  <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 2 }}>Bills On Hold</div>
                </div>
              </div>
            </div>
          )}

        </div>{/* end RIGHT PANEL */}

      </div>{/* end main grid */}

      <YoupiPaymentModal
        open={youpiPosModal.open}
        sessionId={youpiPosModal.session?.sessionId}
        initialSession={youpiPosModal.session}
        isPos={true}
        onOutcome={(finalSession) => {
          if (['RECONCILED', 'SUCCESS', 'OBSERVED_SUCCESS'].includes(finalSession.status)) {
            setYoupiPosModal({ open: false, session: null });
            setAmountEntered(String(grandFinal));
            toast.success(`UPI payment verified${finalSession.observedUtr || finalSession.customerUtr ? ` (UTR: ${finalSession.observedUtr || finalSession.customerUtr})` : ''}! Completing bill...`);
            completeSale();
          }
        }}
        onClose={() => setYoupiPosModal({ open: false, session: null })}
      />
    </div>
  );
}
