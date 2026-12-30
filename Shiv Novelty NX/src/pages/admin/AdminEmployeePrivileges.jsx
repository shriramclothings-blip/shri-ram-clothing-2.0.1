import React, { useCallback, useEffect, useState } from 'react';
import {
  BadgePercent, ShieldCheck, Users, ReceiptText, SlidersHorizontal,
  ShieldAlert, RefreshCw, Search, CheckCircle2, Ban, PauseCircle, Save,
} from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const TABS = [
  { key: 'overview', label: 'Analytics & History', icon: ReceiptText },
  { key: 'employees', label: 'Employee Eligibility', icon: Users },
  { key: 'settings', label: 'Program Rules & Exclusions', icon: SlidersHorizontal },
  { key: 'audit', label: 'Security & Audit Logs', icon: ShieldAlert },
];

export default function AdminEmployeePrivileges() {
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [settings, setSettings] = useState({
    is_enabled: true,
    default_discount_percent: 20,
    allow_stacking_with_coupons: false,
    allow_stacking_with_sale_items: true,
    eligible_categories: [],
    excluded_categories: [],
    excluded_product_ids: [],
    eligible_platforms: ['website', 'website_pos'],
    max_monthly_discount_amount: '',
    max_orders_per_day: 5,
    require_cashier_identity_confirmation: true,
  });
  const [kpis, setKpis] = useState({});
  const [byChannel, setByChannel] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);

  const [txSearch, setTxSearch] = useState('');
  const [txChannel, setTxChannel] = useState('');
  const [empSearch, setEmpSearch] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (txChannel) qs.set('channel', txChannel);
      if (txSearch) qs.set('search', txSearch);
      const res = await api.get(`/v1/admin/employee-benefits?${qs.toString()}`);
      const d = res.data || {};
      if (d.settings) {
        setSettings({
          ...d.settings,
          max_monthly_discount_amount: d.settings.max_monthly_discount_amount ?? '',
        });
      }
      setKpis(d.kpis || {});
      setByChannel(d.by_channel || []);
      setEmployees(d.employees || []);
      setTransactions(d.transactions || []);
      setAuditLogs(d.audit_logs || []);
      setCategories(d.categories || []);
      setProducts(d.products || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load Employee Privilege Management');
    } finally {
      setLoading(false);
    }
  }, [txChannel, txSearch]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const handleSaveSettings = async (e) => {
    e?.preventDefault();
    setSaving(true);
    try {
      await api.patch('/v1/admin/employee-benefits/settings', {
        ...settings,
        max_monthly_discount_amount: settings.max_monthly_discount_amount === '' ? null : Number(settings.max_monthly_discount_amount),
      });
      toast.success('Employee Privilege settings saved');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const togglePlatform = (p) => {
    setSettings((s) => {
      const cur = Array.isArray(s.eligible_platforms) ? s.eligible_platforms : [];
      return {
        ...s,
        eligible_platforms: cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p],
      };
    });
  };

  const toggleArrayId = (field, id) => {
    setSettings((s) => {
      const cur = Array.isArray(s[field]) ? s[field].map(Number) : [];
      const numId = Number(id);
      return {
        ...s,
        [field]: cur.includes(numId) ? cur.filter((x) => x !== numId) : [...cur, numId],
      };
    });
  };

  const patchEmployeePrivilege = async (empId, payload, msg) => {
    try {
      await api.patch(`/v1/admin/employee-benefits/employees/${empId}`, payload);
      toast.success(msg || 'Employee benefit updated');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update employee privilege');
    }
  };

  const setCustomDiscountPrompt = (emp) => {
    const val = window.prompt(
      `Custom discount % for ${emp.name} (leave empty to use global ${settings.default_discount_percent}%):`,
      emp.employee_privilege_discount_override ?? ''
    );
    if (val === null) return;
    patchEmployeePrivilege(
      emp.id,
      { employee_privilege_discount_override: val.trim() === '' ? null : Number(val) },
      val.trim() === '' ? 'Reset to default program %' : `Custom override set to ${val}%`
    );
  };

  const filteredEmployees = employees.filter((e) => {
    const q = empSearch.toLowerCase();
    return !q || [e.name, e.email, e.employee_code, e.department, e.designation, e.card_number]
      .some((f) => String(f || '').toLowerCase().includes(q));
  });

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#112239] via-[#172e4d] to-[#112239] rounded-2xl p-5 text-white shadow-lg flex flex-wrap items-center justify-between gap-4 border border-[#C9A96E]/30">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#E6D5BE]">
            Centralized Benefit Control Center • Website &amp; Website Billing POS
          </div>
          <h1 className="text-xl font-extrabold mt-0.5 flex items-center gap-2">
            <BadgePercent className="w-6 h-6 text-[#E6D5BE]" /> EMPLOYEE PRIVILEGE MANAGEMENT
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
            settings.is_enabled
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50'
              : 'bg-rose-500/20 text-rose-300 border-rose-400/50'
          }`}>
            {settings.is_enabled ? `ACTIVE · FLAT ${settings.default_discount_percent}% OFF` : 'PROGRAM PAUSED'}
          </span>
          <button onClick={loadAll} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              tab === key ? 'bg-[#112239] text-white shadow' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Icon className={`w-4 h-4 ${tab === key ? 'text-[#E6D5BE]' : 'text-slate-400'}`} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: ANALYTICS & TRANSACTIONS */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              ['Total Savings Given', `₹${Number(kpis.total_discount_given || 0).toLocaleString('en-IN')}`, 'bg-[#112239] text-white'],
              ['Privileged Revenue', `₹${Number(kpis.total_net_revenue || 0).toLocaleString('en-IN')}`, 'bg-slate-900 text-white'],
              ['Total Orders/Bills', kpis.total_transactions || 0, 'bg-emerald-700 text-white'],
              ['Eligible Employees', kpis.eligible_employees || 0, 'bg-blue-700 text-white'],
              ['Restricted / Paused', kpis.restricted_employees || 0, 'bg-amber-600 text-white'],
              ['Security Alerts (30d)', kpis.security_alerts_30d || 0, 'bg-rose-700 text-white'],
            ].map(([lbl, val, cls]) => (
              <div key={lbl} className={`rounded-2xl p-4 shadow-sm ${cls}`}>
                <div className="text-[11px] font-semibold opacity-80">{lbl}</div>
                <div className="text-xl font-extrabold mt-2">{val}</div>
              </div>
            ))}
          </div>

          {/* Channel Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {['website', 'website_pos'].map((ch) => {
              const row = byChannel.find((x) => x.purchase_channel === ch) || { count: 0, discount_given: 0, revenue: 0 };
              return (
                <div key={ch} className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between shadow-sm">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {ch === 'website' ? 'Main Ecommerce Website' : 'Website Billing POS (Store)'}
                    </div>
                    <div className="text-sm text-slate-700 mt-1">
                      Transactions: <strong>{row.count}</strong> · Net Revenue: <strong>₹{Number(row.revenue || 0).toLocaleString('en-IN')}</strong>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[11px] text-slate-400">Discount Granted</div>
                    <div className="text-lg font-extrabold text-emerald-700">₹{Number(row.discount_given || 0).toLocaleString('en-IN')}</div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Transactions Table */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-[#112239]">Centralized Employee Discount Transactions</h3>
              <div className="flex flex-wrap gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    value={txSearch}
                    onChange={(e) => setTxSearch(e.target.value)}
                    placeholder="Search order #, emp ID, ref…"
                    className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs outline-none"
                  />
                </div>
                <select value={txChannel} onChange={(e) => setTxChannel(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white">
                  <option value="">All Channels</option>
                  <option value="website">Website</option>
                  <option value="website_pos">Website Billing POS</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="p-3">Tx Ref / Order</th>
                    <th className="p-3">Employee</th>
                    <th className="p-3">Channel &amp; Method</th>
                    <th className="p-3">Subtotal</th>
                    <th className="p-3">Employee Discount</th>
                    <th className="p-3">Final Paid</th>
                    <th className="p-3">Cashier</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((t) => (
                    <tr key={t.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="p-3">
                        <div className="font-mono font-bold text-[#112239]">{t.order_ref || t.transaction_ref}</div>
                        <div className="text-[10px] text-slate-400">{t.transaction_ref}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-slate-800">{t.employee_name}</div>
                        <div className="text-[11px] text-slate-500">{t.employee_code} {t.card_number ? `· ${t.card_number}` : ''}</div>
                      </td>
                      <td className="p-3 uppercase text-[11px]">
                        {t.purchase_channel === 'website_pos' ? 'POS' : 'Website'} · {t.verification_method}
                      </td>
                      <td className="p-3">₹{Number(t.product_subtotal).toLocaleString('en-IN')}</td>
                      <td className="p-3 font-bold text-emerald-700">-₹{Number(t.discount_amount).toLocaleString('en-IN')} ({Number(t.discount_percent)}%)</td>
                      <td className="p-3 font-bold">₹{Number(t.final_payable_amount).toLocaleString('en-IN')}</td>
                      <td className="p-3 text-slate-500">{t.verified_by_cashier_name || 'Self Online'}</td>
                      <td className="p-3 uppercase text-[10px] font-bold">{t.status}</td>
                      <td className="p-3 text-[11px] text-slate-400">{new Date(t.created_at).toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                  {!transactions.length && (
                    <tr><td colSpan={9} className="p-8 text-center text-slate-400">No employee discount transactions recorded yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: INDIVIDUAL EMPLOYEE ELIGIBILITY */}
      {tab === 'employees' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[#112239]">Individual Employee Benefit Controls &amp; Overrides</h3>
            <div className="relative min-w-[260px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search employees, dept, card #…"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="p-3">Employee</th>
                  <th className="p-3">Dept &amp; Card</th>
                  <th className="p-3">Account</th>
                  <th className="p-3">Benefit Rate</th>
                  <th className="p-3">Saved</th>
                  <th className="p-3">Controls</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((emp) => {
                  const enabled = emp.employee_privilege_enabled !== false;
                  const suspended = emp.employee_privilege_suspended === true;
                  const activeEmp = emp.employment_status === 'active' && !emp.is_banned;
                  return (
                    <tr key={emp.id} className="border-b border-slate-100 hover:bg-slate-50">
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{emp.name}</div>
                        <div className="text-[11px] text-slate-500">{emp.employee_code || `EMP-${emp.id}`} · {emp.email}</div>
                      </td>
                      <td className="p-3">
                        <div>{emp.department || 'Staff'} ({emp.designation || emp.role})</div>
                        <div className="text-[11px] font-mono text-slate-400">{emp.card_number ? `${emp.card_number} (${emp.card_status})` : 'No Card'}</div>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${activeEmp ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                          {emp.employment_status || 'active'}
                        </span>
                      </td>
                      <td className="p-3 font-bold">
                        {emp.employee_privilege_discount_override != null
                          ? <span className="text-purple-700">{emp.employee_privilege_discount_override}% (Custom)</span>
                          : <span>{settings.default_discount_percent}% (Default)</span>}
                      </td>
                      <td className="p-3 font-semibold text-emerald-700">₹{Number(emp.savings_total || 0).toLocaleString('en-IN')} ({emp.tx_count}×)</td>
                      <td className="p-3 flex flex-wrap gap-1.5">
                        <button
                          onClick={() => patchEmployeePrivilege(emp.id, { employee_privilege_enabled: !enabled }, enabled ? 'Privilege disabled' : 'Privilege enabled')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold border ${
                            enabled ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {enabled ? <CheckCircle2 className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                          {enabled ? 'Enabled' : 'Disabled'}
                        </button>
                        <button
                          onClick={() => patchEmployeePrivilege(emp.id, { employee_privilege_suspended: !suspended }, suspended ? 'Benefit reactivated' : 'Benefit suspended')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-semibold border ${
                            suspended ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          <PauseCircle className="w-3 h-3" />
                          {suspended ? 'Reactivate' : 'Suspend'}
                        </button>
                        <button
                          onClick={() => setCustomDiscountPrompt(emp)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 font-semibold"
                        >
                          Set %
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: SETTINGS & EXCLUSIONS */}
      {tab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm text-xs">
            <h3 className="text-sm font-bold text-[#112239]">Global Privilege Program Configuration</h3>

            <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <div>
                <div className="font-bold text-slate-900">Enable Employee Privilege Program</div>
                <div className="text-slate-500">Master switch across Website and Website Billing POS</div>
              </div>
              <input type="checkbox" checked={Boolean(settings.is_enabled)} onChange={(e) => setSettings({ ...settings, is_enabled: e.target.checked })} />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Default Employee Discount (%)</label>
                <input
                  type="number" min={0} max={90} step="0.5"
                  value={settings.default_discount_percent}
                  onChange={(e) => setSettings({ ...settings, default_discount_percent: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Max Orders Per Day (0 = unlimited)</label>
                <input
                  type="number" min={0}
                  value={settings.max_orders_per_day}
                  onChange={(e) => setSettings({ ...settings, max_orders_per_day: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Monthly Discount Cap (₹, optional)</label>
                <input
                  type="number" min={0}
                  placeholder="Unlimited"
                  value={settings.max_monthly_discount_amount}
                  onChange={(e) => setSettings({ ...settings, max_monthly_discount_amount: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Eligible Platforms</label>
                <div className="flex gap-3 pt-1.5">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={settings.eligible_platforms?.includes('website')} onChange={() => togglePlatform('website')} />
                    <span>Website</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="checkbox" checked={settings.eligible_platforms?.includes('website_pos')} onChange={() => togglePlatform('website_pos')} />
                    <span>Website POS</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={Boolean(settings.allow_stacking_with_coupons)} onChange={(e) => setSettings({ ...settings, allow_stacking_with_coupons: e.target.checked })} />
                <span>Allow stacking employee discount with promotional coupon codes</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={Boolean(settings.allow_stacking_with_sale_items)} onChange={(e) => setSettings({ ...settings, allow_stacking_with_sale_items: e.target.checked })} />
                <span>Apply employee discount on discounted/sale items</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={Boolean(settings.require_cashier_identity_confirmation)} onChange={(e) => setSettings({ ...settings, require_cashier_identity_confirmation: e.target.checked })} />
                <span>Require cashier photo/identity confirmation at physical POS checkout</span>
              </label>
            </div>

            <button
              type="submit" disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#112239] text-white font-bold hover:bg-[#1d3557]"
            >
              <Save className="w-4 h-4 text-[#E6D5BE]" /> {saving ? 'Saving…' : 'Save Program Settings'}
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm text-xs">
            <h3 className="text-sm font-bold text-[#112239]">Category &amp; Product Exclusions</h3>
            <div>
              <div className="font-semibold text-slate-600 mb-1.5">Excluded Categories (discount will NOT apply to checked categories)</div>
              <div className="max-h-40 overflow-y-auto grid grid-cols-2 gap-1.5 border border-slate-200 p-2.5 rounded-xl bg-slate-50">
                {categories.map((c) => (
                  <label key={c.id} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={(settings.excluded_categories || []).map(Number).includes(Number(c.id))}
                      onChange={() => toggleArrayId('excluded_categories', c.id)}
                    />
                    <span className="truncate">{c.name}</span>
                  </label>
                ))}
                {!categories.length && <span className="text-slate-400">No categories found.</span>}
              </div>
            </div>

            <div>
              <div className="font-semibold text-slate-600 mb-1.5">Excluded Products (specific items blocked from employee discount)</div>
              <div className="max-h-48 overflow-y-auto space-y-1 border border-slate-200 p-2.5 rounded-xl bg-slate-50">
                {products.map((p) => (
                  <label key={p.id} className="flex items-center justify-between gap-2 cursor-pointer py-0.5">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={(settings.excluded_product_ids || []).map(Number).includes(Number(p.id))}
                        onChange={() => toggleArrayId('excluded_product_ids', p.id)}
                      />
                      <span className="truncate">{p.title}</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 shrink-0">{p.product_code || `#${p.id}`}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </form>
      )}

      {/* TAB 4: SECURITY & AUDIT LOGS */}
      {tab === 'audit' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-[#112239] mb-3">Fraud Prevention, Verification &amp; Admin Audit Logs</h3>
          <div className="space-y-2 max-h-[520px] overflow-y-auto text-xs">
            {auditLogs.map((al) => (
              <div
                key={al.id}
                className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                  al.severity === 'security_alert' ? 'bg-rose-50 border-rose-200 text-rose-900' :
                  al.severity === 'warning' ? 'bg-amber-50 border-amber-200 text-amber-900' :
                  'bg-slate-50 border-slate-100 text-slate-800'
                }`}
              >
                <div>
                  <span className="font-bold uppercase">{al.action}</span>
                  <span className="opacity-75"> · Actor: {al.actor_name || 'System'} · Channel: {al.channel || '—'}</span>
                  <div className="text-[11px] opacity-70 font-mono mt-0.5">{JSON.stringify(al.details || {})}</div>
                </div>
                <span className="text-[11px] opacity-70">{new Date(al.created_at).toLocaleString('en-IN')}</span>
              </div>
            ))}
            {!auditLogs.length && <div className="text-slate-400 text-center py-8">No audit logs recorded yet.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
