import React, { useCallback, useEffect, useState } from 'react';
import {
  CreditCard, Users, ShieldCheck, AlertTriangle, XCircle, Clock,
  Plus, Search, Printer, Download, Eye, Layers, Palette, FileSpreadsheet,
  SlidersHorizontal, QrCode, RefreshCw, CheckSquare, FileText, Camera, Send,
} from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import EmployeeFormModal from '../../components/idcards/EmployeeFormModal';
import CardPreviewModal from '../../components/idcards/CardPreviewModal';
import IdCardDesignerTab from '../../components/idcards/IdCardDesignerTab';

const TABS = [
  { key: 'dashboard', label: 'Dashboard', icon: ShieldCheck },
  { key: 'employees', label: 'Employees', icon: Users },
  { key: 'cards', label: 'ID Cards & Generation', icon: CreditCard },
  { key: 'designer', label: 'ID Card Designer', icon: Palette },
  { key: 'categories', label: 'Categories', icon: Layers },
  { key: 'verifications', label: 'Verification Logs', icon: QrCode },
  { key: 'reports', label: 'Reports & Settings', icon: SlidersHorizontal },
];

export default function AdminIdCardManagement() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [dash, setDash] = useState({ stats: {}, recent_cards: [], recent_verifications: [], failed_verifications: [], verification_trend: [], by_category: [], stores: [] });
  const [employees, setEmployees] = useState([]);
  const [cards, setCards] = useState([]);
  const [categories, setCategories] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [settings, setSettings] = useState({ mandatory_fields: [] });
  const [logs, setLogs] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);

  // Filters & Selections
  const [empSearch, setEmpSearch] = useState('');
  const [cardSearch, setCardSearch] = useState('');
  const [cardStatusFilter, setCardStatusFilter] = useState('');
  const [selectedEmpIds, setSelectedEmpIds] = useState([]);
  const [selectedCardIds, setSelectedCardIds] = useState([]);

  // Modals
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [previewCard, setPreviewCard] = useState(null);

  // Quick Generation Form
  const [genForm, setGenForm] = useState({
    employee_id: '',
    category_id: '',
    template_id: '',
    issue_date: new Date().toISOString().slice(0, 10),
    expiry_date: '',
    replace_existing: true,
  });
  const [generating, setGenerating] = useState(false);

  // New Category Form
  const [catForm, setCatForm] = useState({ name: '', code_prefix: 'CUST', badge_color: '#112239', default_validity_months: 24, description: '' });

  // Report Filters
  const [repFilter, setRepFilter] = useState({ date_from: '', date_to: '', department: '', branch: '', status: '' });
  const [repData, setRepData] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, eRes, cRes, catRes, tRes, sRes, lRes] = await Promise.all([
        api.get('/v1/id-cards/dashboard'),
        api.get('/v1/employees?limit=200'),
        api.get('/v1/id-cards?limit=200'),
        api.get('/v1/id-cards/categories'),
        api.get('/v1/id-cards/templates'),
        api.get('/v1/id-cards/settings'),
        api.get('/v1/id-cards/verification-logs?limit=100'),
      ]);
      setDash(dRes.data || {});
      setEmployees(eRes.data?.employees || []);
      setCards(cRes.data?.cards || []);
      setCategories(catRes.data?.categories || []);
      setTemplates(tRes.data?.templates || []);
      setSettings(sRes.data?.settings || { mandatory_fields: [] });
      setLogs(lRes.data?.logs || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load ID Card workspace');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const loadAuditLogs = async () => {
    try {
      const res = await api.get('/v1/id-cards/audit-logs?limit=80');
      setAuditLogs(res.data?.logs || []);
    } catch (_) {}
  };

  useEffect(() => {
    if (activeTab === 'reports') {
      loadAuditLogs();
    }
  }, [activeTab]);

  const handleGenerateSingleOrBulk = async (e) => {
    e.preventDefault();
    const ids = selectedEmpIds.length ? selectedEmpIds : (genForm.employee_id ? [Number(genForm.employee_id)] : []);
    if (!ids.length) return toast.error('Select at least one employee');
    setGenerating(true);
    try {
      const res = await api.post('/v1/id-cards', {
        employee_ids: ids,
        category_id: genForm.category_id || null,
        template_id: genForm.template_id || null,
        issue_date: genForm.issue_date || null,
        expiry_date: genForm.expiry_date || null,
        replace_existing: genForm.replace_existing,
        source_platform: 'website_admin',
      });
      toast.success(`Generated ${res.data.count} official CR80 ID card(s)`);
      setSelectedEmpIds([]);
      await loadAll();
      if (res.data.card) setPreviewCard(res.data.card);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Generation failed');
    } finally {
      setGenerating(false);
    }
  };

  const handleBulkPdfDownload = async () => {
    const ids = selectedCardIds.length ? selectedCardIds : cards.filter((c) => c.status === 'active').map((c) => c.id);
    if (!ids.length) return toast.error('No ID cards selected for bulk print');
    try {
      const res = await api.post('/v1/id-cards/bulk-pdf', { card_ids: ids, mode: 'sheet' }, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shri-ram-id-cards-sheet-${Date.now()}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded A4 Print Sheet for ${ids.length} cards`);
    } catch (err) {
      toast.error('Bulk PDF generation failed');
    }
  };

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    try {
      await api.post('/v1/id-cards/categories', catForm);
      toast.success('ID card category created');
      setCatForm({ name: '', code_prefix: 'CUST', badge_color: '#112239', default_validity_months: 24, description: '' });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add category');
    }
  };

  const toggleMandatory = async (fieldKey) => {
    const cur = Array.isArray(settings.mandatory_fields) ? [...settings.mandatory_fields] : [];
    const next = cur.includes(fieldKey) ? cur.filter((x) => x !== fieldKey) : [...cur, fieldKey];
    try {
      const res = await api.put('/v1/id-cards/settings', { mandatory_fields: next });
      setSettings(res.data.settings);
      toast.success('Mandatory field rules saved');
    } catch (err) {
      toast.error('Failed to update rules');
    }
  };

  const saveGeneralSettings = async () => {
    try {
      const res = await api.put('/v1/id-cards/settings', settings);
      setSettings(res.data.settings);
      toast.success('ID card global settings updated');
    } catch (err) {
      toast.error('Failed to save settings');
    }
  };

  const exportReport = async (format) => {
    const params = new URLSearchParams({ ...repFilter, format }).toString();
    if (format === 'json') {
      const res = await api.get(`/v1/id-cards/reports?${params}`);
      setRepData(res.data);
      return;
    }
    try {
      const res = await api.get(`/v1/id-cards/reports?${params}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shri-ram-id-report.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Exported ${format.toUpperCase()} report`);
    } catch (err) {
      toast.error(`Export ${format.toUpperCase()} failed`);
    }
  };

  const handleInlinePhotoUpload = async (emp, file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error('Photo must be under 5 MB');
    try {
      const fd = new FormData();
      fd.append('photo', file);
      await api.post(`/v1/employees/${emp.id}/photo`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success(`Photo updated for ${emp.full_name || emp.name}`);
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Photo upload failed');
    }
  };

  const handleSendCardDual = async (card) => {
    try {
      const res = await api.post('/v1/employees/communications/send-id-card', { card_id: card.id, attach_pdf: true });
      const del = res.data?.delivery || {};
      toast.success(`ID Card ${card.card_number} sent — Email: ${del.email?.sent ? 'Sent' : (del.email?.reason || 'Skipped')}, WhatsApp: ${del.whatsapp?.sent ? 'Sent' : (del.whatsapp?.reason || 'Skipped')}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send ID card');
    }
  };

  const stats = dash.stats || {};
  const filteredEmployees = employees.filter((e) => {
    const q = empSearch.toLowerCase();
    return !q || [e.full_name, e.email, e.phone, e.employee_code, e.department, e.designation, e.branch_name]
      .some((f) => String(f || '').toLowerCase().includes(q));
  });

  const filteredCards = cards.filter((c) => {
    const q = cardSearch.toLowerCase();
    const matchText = !q || [c.card_number, c.barcode_value, c.full_name, c.employee_code, c.department, c.designation]
      .some((f) => String(f || '').toLowerCase().includes(q));
    const st = c.computed_state?.result || c.status;
    const matchSt = !cardStatusFilter || st === cardStatusFilter;
    return matchText && matchSt;
  });

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#112239] via-[#172e4d] to-[#112239] rounded-2xl p-5 text-white shadow-lg flex flex-wrap items-center justify-between gap-4 border border-[#C9A96E]/30">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#E6D5BE]">
            Centralized Identity Ecosystem • Website, Web POS & Android
          </div>
          <h1 className="text-xl font-extrabold mt-0.5">Shri Ram Clothings — ID Card Management</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Sync Now
          </button>
          <button
            onClick={() => { setEditingEmployee(null); setEmpModalOpen(true); }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C9A96E] text-[#112239] text-xs font-extrabold hover:bg-[#E6D5BE]"
          >
            <Plus className="w-4 h-4" /> Register Employee
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
        {TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => setActiveTab(key)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              activeTab === key
                ? 'bg-[#112239] text-white shadow'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Icon className={`w-4 h-4 ${activeTab === key ? 'text-[#E6D5BE]' : 'text-slate-400'}`} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* 1. DASHBOARD TAB */}
      {activeTab === 'dashboard' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {[
              ['Registered Staff', stats.total_registered_employees || 0, 'bg-slate-900 text-white', Users],
              ['Total ID Cards', stats.total_cards || 0, 'bg-[#112239] text-white', CreditCard],
              ['Active Cards', stats.active_cards || 0, 'bg-emerald-600 text-white', ShieldCheck],
              ['Expired Cards', stats.expired_cards || 0, 'bg-amber-600 text-white', Clock],
              ['Suspended', stats.suspended_cards || 0, 'bg-orange-600 text-white', AlertTriangle],
              ['Revoked', stats.revoked_cards || 0, 'bg-rose-600 text-white', XCircle],
              ['Pending / Draft', stats.pending_cards || 0, 'bg-indigo-600 text-white', FileText],
            ].map(([lbl, val, cls, Icon]) => (
              <div key={lbl} className={`rounded-2xl p-4 shadow-sm ${cls}`}>
                <div className="flex items-center justify-between opacity-80">
                  <span className="text-[11px] font-semibold">{lbl}</span>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="text-2xl font-extrabold mt-2">{val}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Recent Generated Cards */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-[#112239]">Recently Generated ID Cards</h3>
                <button onClick={() => setActiveTab('cards')} className="text-xs text-[#C9A96E] font-bold hover:underline">View All</button>
              </div>
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {(dash.recent_cards || []).map((c) => (
                  <div
                    key={c.id}
                    onClick={() => setPreviewCard(c)}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer border border-slate-100"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {c.photo_url ? (
                        <img src={c.photo_url} alt={c.full_name} className="w-9 h-9 rounded-lg object-cover bg-white border border-slate-200 shrink-0" />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-[#112239] text-[#E6D5BE] font-bold text-xs flex items-center justify-center shrink-0">
                          {String(c.full_name || 'SR').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-800 truncate">{c.full_name}</div>
                        <div className="text-[11px] text-slate-500">{c.card_number} · {c.category_name}</div>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      c.computed_state?.indicatorColor === 'GREEN' ? 'bg-emerald-100 text-emerald-700' :
                      c.computed_state?.indicatorColor === 'ORANGE' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-700'
                    }`}>
                      {c.computed_state?.result || c.status}
                    </span>
                  </div>
                ))}
                {!(dash.recent_cards || []).length && <div className="text-xs text-slate-400 py-8 text-center">No ID cards generated yet.</div>}
              </div>
            </div>

            {/* Recent Verifications */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-[#112239]">Recent Verification Scans</h3>
                <button onClick={() => setActiveTab('verifications')} className="text-xs text-[#C9A96E] font-bold hover:underline">All Scans</button>
              </div>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {(dash.recent_verifications || []).map((v) => (
                  <div key={v.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-slate-800 truncate">{v.employee_name || v.scanned_code}</div>
                      <div className="text-[11px] text-slate-500">
                        {v.card_number || 'Unmatched'} · {v.scan_method.toUpperCase()} ({v.source_platform})
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      v.indicator_color === 'GREEN' ? 'bg-emerald-100 text-emerald-700' :
                      v.indicator_color === 'ORANGE' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'
                    }`}>
                      {v.verification_result}
                    </span>
                  </div>
                ))}
                {!(dash.recent_verifications || []).length && <div className="text-xs text-slate-400 py-8 text-center">No scans logged yet.</div>}
              </div>
            </div>

            {/* Failed / Flagged Verifications */}
            <div className="bg-white rounded-2xl border border-rose-200 p-4 shadow-sm">
              <h3 className="text-sm font-bold text-rose-800 mb-3 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> Failed / Flagged Attempts
              </h3>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {(dash.failed_verifications || []).map((v) => (
                  <div key={v.id} className="p-2.5 rounded-xl bg-rose-50/70 border border-rose-100 text-xs">
                    <div className="flex items-center justify-between">
                      <strong className="text-rose-900">{v.card_number || v.scanned_code}</strong>
                      <span className="font-bold text-rose-700 uppercase text-[10px]">{v.verification_result}</span>
                    </div>
                    <div className="text-[11px] text-rose-700/80 mt-0.5">
                      {v.source_platform} · {new Date(v.verified_at).toLocaleString('en-IN')}
                    </div>
                  </div>
                ))}
                {!(dash.failed_verifications || []).length && (
                  <div className="text-xs text-emerald-700 bg-emerald-50 rounded-xl p-4 text-center">
                    Zero failed or invalid verification attempts recorded.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. EMPLOYEES TAB */}
      {activeTab === 'employees' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search employees by name, Employee ID, department, phone, branch…"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs outline-none"
              />
            </div>
            {selectedEmpIds.length > 0 && (
              <button
                onClick={() => setActiveTab('cards')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
              >
                <CheckSquare className="w-4 h-4" /> Bulk Issue Cards ({selectedEmpIds.length})
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                  <th className="p-3">
                    <input
                      type="checkbox"
                      checked={filteredEmployees.length > 0 && selectedEmpIds.length === filteredEmployees.length}
                      onChange={(e) => setSelectedEmpIds(e.target.checked ? filteredEmployees.map((x) => x.id) : [])}
                    />
                  </th>
                  <th className="p-3">Employee</th>
                  <th className="p-3">Emp ID</th>
                  <th className="p-3">Dept & Designation</th>
                  <th className="p-3">Branch</th>
                  <th className="p-3">Active Card</th>
                  <th className="p-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((emp) => (
                  <tr key={emp.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={selectedEmpIds.includes(emp.id)}
                        onChange={(e) => setSelectedEmpIds((prev) => e.target.checked ? [...prev, emp.id] : prev.filter((id) => id !== emp.id))}
                      />
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-2.5">
                        <div className="relative shrink-0">
                          {emp.photo_url ? (
                            <img src={emp.photo_url} alt={emp.full_name} className="w-10 h-10 rounded-xl object-cover border border-slate-200 bg-slate-100" />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-[#112239] text-[#E6D5BE] font-extrabold text-xs flex items-center justify-center border border-[#C9A96E]/40">
                              {String(emp.full_name || 'SR').slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <label
                            title="Upload / Update Employee Photo"
                            className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#C9A96E] text-[#112239] flex items-center justify-center cursor-pointer shadow border border-white hover:bg-[#E6D5BE]"
                          >
                            <Camera className="w-2.5 h-2.5" />
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => handleInlinePhotoUpload(emp, e.target.files?.[0])}
                            />
                          </label>
                        </div>
                        <div>
                          <div className="font-bold text-slate-900">{emp.full_name}</div>
                          <div className="text-[11px] text-slate-500">{emp.email} · {emp.phone || '—'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="p-3 font-mono font-semibold">{emp.employee_code || `EMP-${emp.id}`}</td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-800">{emp.designation || emp.role}</div>
                      <div className="text-[11px] text-slate-500">{emp.department || 'General'}</div>
                    </td>
                    <td className="p-3">{emp.branch_name || 'Main Branch'}</td>
                    <td className="p-3">
                      {emp.active_card_number ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-mono font-bold text-[11px]">
                          {emp.active_card_number} ({emp.active_card_status})
                        </span>
                      ) : (
                        <span className="text-slate-400">No Card</span>
                      )}
                    </td>
                    <td className="p-3 flex items-center gap-1.5 flex-wrap">
                      <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-700">
                        <Camera className="w-3 h-3" /> Photo
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => handleInlinePhotoUpload(emp, e.target.files?.[0])}
                        />
                      </label>
                      <button
                        onClick={() => { setEditingEmployee(emp); setEmpModalOpen(true); }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 font-semibold"
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => {
                          setSelectedEmpIds([emp.id]);
                          setGenForm((f) => ({ ...f, employee_id: String(emp.id) }));
                          setActiveTab('cards');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#112239] text-white font-semibold"
                      >
                        Issue ID
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. ID CARDS & GENERATION TAB */}
      {activeTab === 'cards' && (
        <div className="space-y-5">
          {/* Generator Box */}
          <form onSubmit={handleGenerateSingleOrBulk} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-bold text-[#112239]">
                {selectedEmpIds.length > 1
                  ? `Bulk Generate Official ID Cards (${selectedEmpIds.length} Employees Selected)`
                  : 'Generate New CR80 ID Card'}
              </h3>
              {selectedEmpIds.length > 0 && (
                <button type="button" onClick={() => setSelectedEmpIds([])} className="text-xs text-rose-600 font-semibold">
                  Clear {selectedEmpIds.length} Selection(s)
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Employee</label>
                <select
                  disabled={selectedEmpIds.length > 1}
                  value={genForm.employee_id}
                  onChange={(e) => setGenForm({ ...genForm, employee_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">{selectedEmpIds.length > 1 ? `${selectedEmpIds.length} bulk selected` : 'Select Employee…'}</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.full_name} ({e.employee_code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">ID Category</label>
                <select
                  value={genForm.category_id}
                  onChange={(e) => setGenForm({ ...genForm, category_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">Default (Employee ID)</option>
                  {categories.filter((c) => c.is_active).map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.code_prefix})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">CR80 Template</label>
                <select
                  value={genForm.template_id}
                  onChange={(e) => setGenForm({ ...genForm, template_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                >
                  <option value="">Default Template</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Issue Date</label>
                <input
                  type="date"
                  value={genForm.issue_date}
                  onChange={(e) => setGenForm({ ...genForm, issue_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Expiry Date (optional)</label>
                <input
                  type="date"
                  value={genForm.expiry_date}
                  onChange={(e) => setGenForm({ ...genForm, expiry_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={genForm.replace_existing}
                  onChange={(e) => setGenForm({ ...genForm, replace_existing: e.target.checked })}
                />
                <span>Automatically invalidate older active card for the same employee</span>
              </label>
              <button
                type="submit"
                disabled={generating}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#112239] text-white text-xs font-bold hover:bg-[#1d3557]"
              >
                <CreditCard className="w-4 h-4 text-[#E6D5BE]" />
                <span>{generating ? 'Generating…' : selectedEmpIds.length > 1 ? `Generate ${selectedEmpIds.length} ID Cards` : 'Generate ID Card'}</span>
              </button>
            </div>
          </form>

          {/* Cards Registry */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <div className="relative min-w-[220px] flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    value={cardSearch}
                    onChange={(e) => setCardSearch(e.target.value)}
                    placeholder="Search card #, employee name, barcode, dept…"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs outline-none"
                  />
                </div>
                <select
                  value={cardStatusFilter}
                  onChange={(e) => setCardStatusFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                >
                  <option value="">All Statuses</option>
                  {['active', 'pending_approval', 'draft', 'suspended', 'expired', 'revoked', 'replaced'].map((s) => (
                    <option key={s} value={s}>{s.toUpperCase()}</option>
                  ))}
                </select>
              </div>
              <button
                onClick={handleBulkPdfDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#112239] text-white text-xs font-bold"
              >
                <Printer className="w-4 h-4 text-[#E6D5BE]" /> Bulk Print Sheet PDF ({selectedCardIds.length || 'All Active'})
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                    <th className="p-3">
                      <input
                        type="checkbox"
                        checked={filteredCards.length > 0 && selectedCardIds.length === filteredCards.length}
                        onChange={(e) => setSelectedCardIds(e.target.checked ? filteredCards.map((x) => x.id) : [])}
                      />
                    </th>
                    <th className="p-3">Card No.</th>
                    <th className="p-3">Employee</th>
                    <th className="p-3">Category</th>
                    <th className="p-3">Validity</th>
                    <th className="p-3">Source</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Preview / Export</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCards.map((c) => {
                    const st = c.computed_state?.result || c.status;
                    return (
                      <tr key={c.id} className="border-b border-slate-100 hover:bg-slate-50">
                        <td className="p-3">
                          <input
                            type="checkbox"
                            checked={selectedCardIds.includes(c.id)}
                            onChange={(e) => setSelectedCardIds((prev) => e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id))}
                          />
                        </td>
                        <td className="p-3 font-mono font-bold text-[#112239]">{c.card_number}</td>
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{c.full_name}</div>
                          <div className="text-[11px] text-slate-500">{c.employee_code} · {c.department || 'General'}</div>
                        </td>
                        <td className="p-3">{c.category_name || 'Employee ID'}</td>
                        <td className="p-3 text-[11px]">
                          {c.issue_date ? new Date(c.issue_date).toLocaleDateString('en-GB') : '—'} → {c.expiry_date ? new Date(c.expiry_date).toLocaleDateString('en-GB') : 'Open'}
                        </td>
                        <td className="p-3 uppercase text-[11px] text-slate-500">{c.source_channel}</td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            c.computed_state?.indicatorColor === 'GREEN' ? 'bg-emerald-100 text-emerald-700' :
                            c.computed_state?.indicatorColor === 'ORANGE' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-700'
                          }`}>
                            {st}
                          </span>
                        </td>
                        <td className="p-3 flex items-center gap-1.5 flex-wrap">
                          <button
                            onClick={() => setPreviewCard(c)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-[#112239] hover:text-white font-semibold transition"
                          >
                            <Eye className="w-3.5 h-3.5" /> Open Card
                          </button>
                          <button
                            onClick={() => handleSendCardDual(c)}
                            title="Send CR80 ID Card PDF via Email & WhatsApp"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-700 border border-emerald-200 font-semibold transition"
                          >
                            <Send className="w-3.5 h-3.5" /> Email / WA
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. ID CARD DESIGNER TAB */}
      {activeTab === 'designer' && (
        <IdCardDesignerTab templates={templates} categories={categories} employees={employees} onReload={loadAll} />
      )}

      {/* 5. CATEGORIES TAB */}
      {activeTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleCreateCategory} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
            <h3 className="text-sm font-bold text-[#112239]">Add Custom ID Card Category</h3>
            <input
              required
              value={catForm.name}
              onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
              placeholder="Category Name (e.g. Tailoring Master ID)"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                value={catForm.code_prefix}
                onChange={(e) => setCatForm({ ...catForm, code_prefix: e.target.value.toUpperCase() })}
                placeholder="Prefix (e.g. TLR)"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs uppercase"
              />
              <input
                type="number"
                value={catForm.default_validity_months}
                onChange={(e) => setCatForm({ ...catForm, default_validity_months: Number(e.target.value) })}
                placeholder="Validity Months"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span>Badge Color:</span>
              <input type="color" value={catForm.badge_color} onChange={(e) => setCatForm({ ...catForm, badge_color: e.target.value })} />
            </div>
            <textarea
              rows={2}
              value={catForm.description}
              onChange={(e) => setCatForm({ ...catForm, description: e.target.value })}
              placeholder="Purpose & access scope"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#112239] text-white text-xs font-bold">
              Create Category
            </button>
          </form>

          <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {categories.map((cat) => (
              <div key={cat.id} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col justify-between shadow-sm">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sm text-slate-900">{cat.name}</span>
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded text-white font-bold" style={{ background: cat.badge_color || '#112239' }}>
                      {cat.code_prefix}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{cat.description || 'Custom category'}</p>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 mt-3 pt-2 border-t border-slate-100">
                  <span>Validity: {cat.default_validity_months} mos</span>
                  <span>Cards: <strong className="text-slate-700">{cat.card_count || 0}</strong></span>
                  <span>{cat.is_system ? 'System' : 'Custom'}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. VERIFICATION LOGS TAB */}
      {activeTab === 'verifications' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#112239]">Centralized Verification Activity (Android App, Website POS & Public)</h3>
            <span className="text-xs text-slate-500">{logs.length} recent records</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 bg-slate-50">
                  <th className="p-3">Ref</th>
                  <th className="p-3">Card / Scanned Code</th>
                  <th className="p-3">Employee</th>
                  <th className="p-3">Method & Source</th>
                  <th className="p-3">Verified By</th>
                  <th className="p-3">Result</th>
                  <th className="p-3">Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((vl) => (
                  <tr key={vl.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="p-3 font-mono text-[11px]">{vl.verification_ref}</td>
                    <td className="p-3 font-mono font-bold">{vl.card_number || vl.scanned_code}</td>
                    <td className="p-3">
                      <div className="font-semibold">{vl.employee_name || '—'}</div>
                      <div className="text-[11px] text-slate-400">{vl.employee_code || ''} {vl.department ? `· ${vl.department}` : ''}</div>
                    </td>
                    <td className="p-3 uppercase text-[11px]">{vl.scan_method} · {vl.source_platform}</td>
                    <td className="p-3">{vl.verified_by_name || 'System'}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        vl.indicator_color === 'GREEN' ? 'bg-emerald-100 text-emerald-700' :
                        vl.indicator_color === 'ORANGE' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-700'
                      }`}>
                        {vl.verification_result}
                      </span>
                    </td>
                    <td className="p-3 text-[11px] text-slate-500">{new Date(vl.verified_at).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 7. REPORTS & SETTINGS TAB */}
      {activeTab === 'reports' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Mandatory Field Config & Settings */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
            <h3 className="text-sm font-bold text-[#112239]">Mandatory Field Rules & Card Policy</h3>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                ['name', 'Full Name (Always Required)'],
                ['email', 'Email Address'],
                ['phone', 'Mobile Number'],
                ['employee_code', 'Employee ID'],
                ['department', 'Department'],
                ['designation', 'Designation'],
                ['branch_name', 'Branch'],
                ['id_photo_url', 'Profile Photo'],
                ['date_of_birth', 'Date of Birth'],
                ['blood_group', 'Blood Group'],
                ['residential_address', 'Residential Address'],
              ].map(([key, lbl]) => (
                <label key={key} className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    disabled={key === 'name' || key === 'email'}
                    checked={key === 'name' || key === 'email' || (settings.mandatory_fields || []).includes(key)}
                    onChange={() => toggleMandatory(key)}
                  />
                  <span>{lbl}</span>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
              <div>
                <label className="text-slate-600 font-semibold block mb-1">Card Number Prefix</label>
                <input
                  value={settings.card_number_prefix || 'SRCL'}
                  onChange={(e) => setSettings({ ...settings, card_number_prefix: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 uppercase"
                />
              </div>
              <div>
                <label className="text-slate-600 font-semibold block mb-1">Default Validity (Months)</label>
                <input
                  type="number"
                  value={settings.default_validity_months || 24}
                  onChange={(e) => setSettings({ ...settings, default_validity_months: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(settings.require_approval)}
                onChange={(e) => setSettings({ ...settings, require_approval: e.target.checked })}
              />
              <span>Require Admin Approval before POS/Staff-issued cards become Active</span>
            </label>

            <button onClick={saveGeneralSettings} className="w-full py-2.5 rounded-xl bg-[#112239] text-white text-xs font-bold">
              Save ID Card Settings
            </button>
          </div>

          {/* Reports & Audit Logs */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
              <h3 className="text-sm font-bold text-[#112239]">ID Card Reports & Exports (PDF & Excel)</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <input type="date" value={repFilter.date_from} onChange={(e) => setRepFilter({ ...repFilter, date_from: e.target.value })} className="px-2.5 py-2 rounded-lg border border-slate-300" />
                <input type="date" value={repFilter.date_to} onChange={(e) => setRepFilter({ ...repFilter, date_to: e.target.value })} className="px-2.5 py-2 rounded-lg border border-slate-300" />
                <input value={repFilter.department} onChange={(e) => setRepFilter({ ...repFilter, department: e.target.value })} placeholder="Department" className="px-2.5 py-2 rounded-lg border border-slate-300" />
                <input value={repFilter.branch} onChange={(e) => setRepFilter({ ...repFilter, branch: e.target.value })} placeholder="Branch" className="px-2.5 py-2 rounded-lg border border-slate-300" />
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => exportReport('json')} className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold">
                  Run Preview Report
                </button>
                <button onClick={() => exportReport('pdf')} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#112239] text-white text-xs font-bold">
                  <Download className="w-3.5 h-3.5 text-[#E6D5BE]" /> Export PDF Report
                </button>
                <button onClick={() => exportReport('xlsx')} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 text-white text-xs font-bold">
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel (.xlsx)
                </button>
              </div>
              {repData?.summary && (
                <div className="grid grid-cols-4 gap-2 text-center text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
                  <div><div className="text-slate-500">Matched Cards</div><strong className="text-base">{repData.summary.total_cards}</strong></div>
                  <div><div className="text-slate-500">Total Scans</div><strong className="text-base">{repData.summary.total_verifications}</strong></div>
                  <div><div className="text-slate-500">Passed</div><strong className="text-base text-emerald-700">{repData.summary.passed_verifications}</strong></div>
                  <div><div className="text-slate-500">Flagged</div><strong className="text-base text-rose-700">{repData.summary.flagged_verifications}</strong></div>
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h3 className="text-sm font-bold text-[#112239] mb-3">Immutable Audit Trail</h3>
              <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
                {auditLogs.map((al) => (
                  <div key={al.id} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <div>
                      <span className="font-bold text-slate-800">{al.action}</span>
                      <span className="text-slate-500"> · {al.entity_type} #{al.entity_id || '-'} · by {al.actor_name}</span>
                    </div>
                    <span className="text-[11px] text-slate-400">{new Date(al.created_at).toLocaleString('en-IN')}</span>
                  </div>
                ))}
                {!auditLogs.length && <div className="text-slate-400">No audit entries yet.</div>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <EmployeeFormModal
        open={empModalOpen}
        onClose={() => setEmpModalOpen(false)}
        onSaved={loadAll}
        initialEmployee={editingEmployee}
        mandatoryFields={settings.mandatory_fields || []}
        categories={categories}
        managers={employees}
        stores={dash.stores || []}
        sourcePlatform="website_admin"
      />
      <CardPreviewModal
        card={previewCard}
        onClose={() => setPreviewCard(null)}
        onUpdated={async (newCard) => {
          await loadAll();
          if (newCard) setPreviewCard(newCard);
          else if (previewCard?.id) {
            api.get(`/v1/id-cards/${previewCard.id}`).then((r) => setPreviewCard(r.data.card)).catch(() => setPreviewCard(null));
          }
        }}
        sourcePlatform="website_admin"
      />
    </div>
  );
}
