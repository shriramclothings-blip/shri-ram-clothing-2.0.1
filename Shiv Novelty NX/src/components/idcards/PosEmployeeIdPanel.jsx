import React, { useCallback, useEffect, useState } from 'react';
import {
  Users, CreditCard, Search, UserPlus, Upload, Printer, Download,
  Eye, RefreshCw, ShieldCheck, CheckCircle2, AlertTriangle, XCircle, QrCode,
} from 'lucide-react';
import api from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import toast from 'react-hot-toast';
import EmployeeFormModal from './EmployeeFormModal';
import CardPreviewModal from './CardPreviewModal';

export default function PosEmployeeIdPanel() {
  const { user } = useAuth();
  const isAdminLevel = ['super_admin', 'admin', 'business_owner'].includes(user?.role);
  const perms = Array.isArray(user?.permissions) ? user.permissions : [];

  const canManageEmployees = isAdminLevel || perms.includes('id_cards.manage_employees') || perms.includes('erp.manage_users') || perms.includes('erp.manage_pos');
  const canGenerateCards = isAdminLevel || perms.includes('id_cards.generate') || perms.includes('erp.manage_pos');
  const canApproveRevoke = isAdminLevel || perms.includes('id_cards.approve_revoke') || perms.includes('erp.manage_users');

  const [employees, setEmployees] = useState([]);
  const [cards, setCards] = useState([]);
  const [categories, setCategories] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [settings, setSettings] = useState({ mandatory_fields: [] });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedEmp, setSelectedEmp] = useState(null);
  const [empDetail, setEmpDetail] = useState(null);

  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState(null);
  const [previewCard, setPreviewCard] = useState(null);

  const [genCatId, setGenCatId] = useState('');
  const [genTplId, setGenTplId] = useState('');
  const [generating, setGenerating] = useState(false);

  // Instant Verification Bar
  const [verifyCode, setVerifyCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [eRes, cRes, catRes, tRes, sRes] = await Promise.all([
        api.get('/v1/employees?limit=150'),
        api.get('/v1/id-cards?limit=150'),
        api.get('/v1/id-cards/categories'),
        api.get('/v1/id-cards/templates'),
        api.get('/v1/id-cards/settings'),
      ]);
      const empList = eRes.data?.employees || [];
      setEmployees(empList);
      setCards(cRes.data?.cards || []);
      setCategories(catRes.data?.categories || []);
      setTemplates(tRes.data?.templates || []);
      setSettings(sRes.data?.settings || { mandatory_fields: [] });
      if (empList.length && !selectedEmp) {
        setSelectedEmp(empList[0]);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load POS Employee & ID directory');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  useEffect(() => {
    if (!selectedEmp?.id) {
      setEmpDetail(null);
      return;
    }
    api.get(`/v1/employees/${selectedEmp.id}`)
      .then((res) => setEmpDetail(res.data))
      .catch(() => {});
  }, [selectedEmp?.id, cards.length]);

  const handlePhotoUpload = async (empId, file) => {
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('photo', file);
      await api.post(`/v1/employees/${empId}/photo`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success('Employee photograph updated across Website & POS');
      await loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Photo upload failed');
    }
  };

  const handleIssueCard = async (empId) => {
    if (!canGenerateCards) return toast.error('Permission required to generate ID cards');
    setGenerating(true);
    try {
      const res = await api.post('/v1/id-cards', {
        employee_id: empId,
        category_id: genCatId || null,
        template_id: genTplId || null,
        replace_existing: true,
        source_platform: 'website_pos',
      });
      toast.success(`ID Card ${res.data.card?.card_number} issued & synced to Main Website!`);
      await loadAll();
      if (res.data.card) setPreviewCard(res.data.card);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate ID card');
    } finally {
      setGenerating(false);
    }
  };

  const handleQuickVerify = async (e) => {
    e.preventDefault();
    if (!verifyCode.trim()) return;
    setVerifying(true);
    try {
      const isBarcodeStyle = /^SNX-|^SRCL-|^[A-Z]{2,5}-[0-9]+$/i.test(verifyCode.trim());
      const endpoint = isBarcodeStyle ? '/v1/id-cards/verify/barcode' : '/v1/id-cards/verify/qr';
      const payload = isBarcodeStyle
        ? { barcode: verifyCode.trim(), source_platform: 'website_pos' }
        : { code: verifyCode.trim(), source_platform: 'website_pos' };
      const res = await api.post(endpoint, payload);
      setVerifyResult(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Verification failed');
    } finally {
      setVerifying(false);
    }
  };

  const handleReplacementRequest = async (card) => {
    const reason = window.prompt('Reason for replacement request (e.g., Damaged / Lost):', 'Requested at POS counter');
    if (reason === null) return;
    try {
      const res = await api.post(`/v1/id-cards/${card.id}/replace`, {
        reason,
        source_platform: 'website_pos',
      });
      toast.success(`Replacement card ${res.data.card?.card_number} generated!`);
      await loadAll();
      if (res.data.card) setPreviewCard(res.data.card);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Replacement failed');
    }
  };

  const filtered = employees.filter((e) => {
    const q = search.toLowerCase();
    return !q || [e.full_name, e.employee_code, e.phone, e.email, e.department, e.designation, e.active_card_number]
      .some((f) => String(f || '').toLowerCase().includes(q));
  });

  const activeEmpCards = empDetail?.cards || cards.filter((c) => c.employee_id === selectedEmp?.id);

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="bg-[#112239] text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#E6D5BE]">
            Website Billing POS — Centralized Identity Portal
          </div>
          <h2 className="text-lg font-extrabold">EMPLOYEE & ID MANAGEMENT</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Sync
          </button>
          {canManageEmployees && (
            <button
              onClick={() => { setEditingEmp(null); setEmpModalOpen(true); }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C9A96E] text-[#112239] text-xs font-extrabold hover:bg-[#E6D5BE]"
            >
              <UserPlus className="w-4 h-4" /> Register Employee
            </button>
          )}
        </div>
      </div>

      {/* Instant Verification Strip */}
      <form onSubmit={handleQuickVerify} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-[#112239]">
          <QrCode className="w-4 h-4 text-[#C9A96E]" /> Verify Employee ID:
        </div>
        <input
          value={verifyCode}
          onChange={(e) => setVerifyCode(e.target.value)}
          placeholder="Scan Barcode (SNX-00001) or paste QR Token / Verify Link…"
          className="flex-1 min-w-[240px] px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none"
        />
        <button
          type="submit"
          disabled={verifying}
          className="px-4 py-2 rounded-xl bg-[#112239] text-white text-xs font-bold hover:bg-[#1d3557]"
        >
          {verifying ? 'Checking…' : 'Verify ID'}
        </button>

        {verifyResult && (
          <div className={`w-full mt-1 p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
            verifyResult.indicator_color === 'GREEN' ? 'bg-emerald-50 border-emerald-300 text-emerald-900' :
            verifyResult.indicator_color === 'ORANGE' ? 'bg-amber-50 border-amber-300 text-amber-900' :
            'bg-rose-50 border-rose-300 text-rose-900'
          }`}>
            <div className="flex items-center gap-2.5">
              {verifyResult.indicator_color === 'GREEN' ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> :
               verifyResult.indicator_color === 'ORANGE' ? <AlertTriangle className="w-5 h-5 text-amber-600" /> :
               <XCircle className="w-5 h-5 text-rose-600" />}
              <div>
                <strong>{verifyResult.status_label}</strong>
                {verifyResult.employee && (
                  <span> — {verifyResult.employee.full_name} ({verifyResult.employee.employee_code}) · {verifyResult.card?.card_number}</span>
                )}
                <div className="text-[11px] opacity-80">{verifyResult.message} (Ref: {verifyResult.verification_ref})</div>
              </div>
            </div>
            <button type="button" onClick={() => setVerifyResult(null)} className="text-[11px] underline">Dismiss</button>
          </div>
        )}
      </form>

      {/* Split Master-Detail Directory */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left List */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-sm">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employees, card #, phone…"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs outline-none"
            />
          </div>

          <div className="space-y-2 max-h-[480px] overflow-y-auto">
            {filtered.map((emp) => {
              const isSel = selectedEmp?.id === emp.id;
              return (
                <div
                  key={emp.id}
                  onClick={() => setSelectedEmp(emp)}
                  className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition ${
                    isSel ? 'border-[#112239] bg-slate-50 shadow-sm' : 'border-slate-100 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img src={emp.photo_url || '/logo-dark.png'} alt="" className="w-10 h-10 rounded-lg object-cover border border-slate-200 bg-white shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 truncate">{emp.full_name}</div>
                      <div className="text-[11px] text-slate-500 truncate">{emp.employee_code} · {emp.designation || emp.role}</div>
                    </div>
                  </div>
                  {emp.active_card_number ? (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-mono text-[10px] font-bold shrink-0">
                      {emp.active_card_number}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 shrink-0">No ID Card</span>
                  )}
                </div>
              );
            })}
            {!filtered.length && <div className="text-xs text-slate-400 text-center py-8">No employees match search.</div>}
          </div>
        </div>

        {/* Right Selected Employee & Cards */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-sm">
          {!selectedEmp ? (
            <div className="text-center py-16 text-xs text-slate-400">Select an employee to view profile, upload photo, or issue CR80 ID cards.</div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-4">
                  <img src={selectedEmp.photo_url || '/logo-dark.png'} alt="" className="w-16 h-20 rounded-xl object-cover border-2 border-[#112239]/30 bg-slate-100" />
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900">{selectedEmp.full_name}</h3>
                    <div className="text-xs font-semibold text-[#C9A96E]">{selectedEmp.designation || selectedEmp.role}</div>
                    <div className="text-xs text-slate-500 mt-1">
                      {selectedEmp.employee_code} · {selectedEmp.department || 'Operations'} · {selectedEmp.branch_name}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{selectedEmp.email} · {selectedEmp.phone || 'No mobile'}</div>
                  </div>
                </div>

                {canManageEmployees && (
                  <div className="flex flex-wrap gap-2">
                    <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold">
                      <Upload className="w-3.5 h-3.5" /> Photo
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handlePhotoUpload(selectedEmp.id, e.target.files?.[0])} />
                    </label>
                    <button
                      onClick={() => { setEditingEmp(selectedEmp); setEmpModalOpen(true); }}
                      className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold"
                    >
                      Edit Profile
                    </button>
                  </div>
                )}
              </div>

              {/* Generate Card Bar */}
              {canGenerateCards && (
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center gap-2 text-xs">
                  <select value={genCatId} onChange={(e) => setGenCatId(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white">
                    <option value="">Default Category</option>
                    {categories.filter((c) => c.is_active).map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <select value={genTplId} onChange={(e) => setGenTplId(e.target.value)} className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white">
                    <option value="">Default CR80 Template</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                  <button
                    onClick={() => handleIssueCard(selectedEmp.id)}
                    disabled={generating}
                    className="ml-auto inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#112239] text-white font-bold hover:bg-[#1d3557]"
                  >
                    <CreditCard className="w-4 h-4 text-[#E6D5BE]" />
                    <span>{generating ? 'Issuing…' : 'Generate ID Card'}</span>
                  </button>
                </div>
              )}

              {/* Employee's ID Cards */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Issued ID Cards ({activeEmpCards.length})</div>
                {activeEmpCards.map((c) => {
                  const st = c.computed_state?.result || c.status;
                  return (
                    <div key={c.id} className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-extrabold text-sm text-[#112239]">{c.card_number}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            c.computed_state?.indicatorColor === 'GREEN' ? 'bg-emerald-100 text-emerald-700' :
                            c.computed_state?.indicatorColor === 'ORANGE' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-700'
                          }`}>
                            {st}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {c.category_name} · Barcode: <span className="font-mono">{c.barcode_value}</span> · Exp: {c.expiry_date ? new Date(c.expiry_date).toLocaleDateString('en-GB') : 'Open'}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <button
                          onClick={() => setPreviewCard(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#112239] text-white font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5" /> Preview / QR / Print
                        </button>
                        {st !== 'replaced' && st !== 'revoked' && canGenerateCards && (
                          <button
                            onClick={() => handleReplacementRequest(c)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-purple-50 text-purple-800 border border-purple-200 font-semibold"
                          >
                            <RefreshCw className="w-3.5 h-3.5" /> Replace
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {!activeEmpCards.length && (
                  <div className="p-6 text-center rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-500">
                    No ID card issued yet for this employee.
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <EmployeeFormModal
        open={empModalOpen}
        onClose={() => setEmpModalOpen(false)}
        onSaved={loadAll}
        initialEmployee={editingEmp}
        mandatoryFields={settings.mandatory_fields || []}
        categories={categories}
        managers={employees}
        sourcePlatform="website_pos"
      />
      <CardPreviewModal
        card={previewCard}
        onClose={() => setPreviewCard(null)}
        onUpdated={loadAll}
        canApproveRevoke={canApproveRevoke}
        sourcePlatform="website_pos"
      />
    </div>
  );
}
