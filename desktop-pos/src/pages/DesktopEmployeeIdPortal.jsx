import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  CheckCircle2,
  CreditCard,
  Download,
  Eye,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { api, resolveImageUrl } from '../services/api';

const EMPTY_FORM = {
  name: '',
  email: '',
  phone: '',
  department: '',
  designation: '',
  branch_name: 'Main Branch',
  employee_category: 'Store Staff',
  role: 'employee',
  blood_group: '',
  gender: '',
  date_of_birth: '',
  residential_address: '',
  employment_status: 'active',
};

export default function DesktopEmployeeIdPortal({ notify, isOnline = true }) {
  const [subTab, setSubTab] = useState('employees'); // employees | cards | verify
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [employees, setEmployees] = useState([]);
  const [cards, setCards] = useState([]);
  const [categories, setCategories] = useState([]);
  const [templates, setTemplates] = useState([]);

  // Register Employee Modal
  const [showRegister, setShowRegister] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [dupMatches, setDupMatches] = useState([]);

  // Generate ID Card Modal
  const [genEmp, setGenEmp] = useState(null);
  const [genCategoryId, setGenCategoryId] = useState('');
  const [genTemplateId, setGenTemplateId] = useState('');

  // Card Preview Modal
  const [previewCard, setPreviewCard] = useState(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);

  // Quick Scanner / Verification
  const [scanInput, setScanInput] = useState('');
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState('');

  const loadAll = async () => {
    if (!isOnline) return;
    setLoading(true);
    try {
      const [eRes, cRes, catRes, tplRes] = await Promise.all([
        api.get('/v1/employees', { params: { search: search.trim() || undefined } }).catch(() => ({ data: { employees: [] } })),
        api.get('/v1/id-cards', { params: { status: statusFilter !== 'all' ? statusFilter : undefined, search: search.trim() || undefined } }).catch(() => ({ data: { cards: [] } })),
        api.get('/v1/id-cards/categories').catch(() => ({ data: { categories: [] } })),
        api.get('/v1/id-cards/templates').catch(() => ({ data: { templates: [] } })),
      ]);
      setEmployees(eRes.data?.employees || []);
      setCards(cRes.data?.cards || []);
      setCategories(catRes.data?.categories || []);
      setTemplates(tplRes.data?.templates || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [statusFilter]);

  useEffect(() => {
    return () => {
      if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    };
  }, [previewBlobUrl]);

  const handleCheckDuplicate = async () => {
    if (!form.name && !form.phone && !form.email) return;
    try {
      const res = await api.post('/v1/employees/check-duplicate', {
        name: form.name,
        phone: form.phone,
        email: form.email,
      });
      setDupMatches(res.data?.matches || []);
    } catch (_) {}
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim()) {
      return notify && notify('error', 'Full name and mobile number are required.');
    }
    setLoading(true);
    try {
      await api.post('/v1/employees', form);
      notify && notify('success', `Employee "${form.name}" registered in centralized system.`);
      setShowRegister(false);
      setForm(EMPTY_FORM);
      setDupMatches([]);
      await loadAll();
    } catch (err) {
      notify && notify('error', err.response?.data?.message || 'Failed to register employee');
    } finally {
      setLoading(false);
    }
  };

  const handlePhotoUpload = async (empId, file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('photo', file);
    try {
      await api.post(`/v1/employees/${empId}/photo`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      notify && notify('success', 'Employee photo uploaded & synced across all portals.');
      await loadAll();
    } catch (err) {
      notify && notify('error', err.response?.data?.message || 'Photo upload failed');
    }
  };

  const handleGenerateCard = async (e) => {
    e.preventDefault();
    if (!genEmp) return;
    setLoading(true);
    try {
      await api.post('/v1/id-cards', {
        employee_id: genEmp.id,
        category_id: genCategoryId || undefined,
        template_id: genTemplateId || undefined,
      });
      notify && notify('success', `Official CR80 ID Card issued for ${genEmp.name}`);
      setGenEmp(null);
      setSubTab('cards');
      await loadAll();
    } catch (err) {
      notify && notify('error', err.response?.data?.message || 'ID card generation failed');
    } finally {
      setLoading(false);
    }
  };

  const openCardPreview = async (card) => {
    setPreviewCard(card);
    setPreviewLoading(true);
    if (previewBlobUrl) URL.revokeObjectURL(previewBlobUrl);
    setPreviewBlobUrl('');
    try {
      const res = await api.get(`/v1/id-cards/${card.id}/png?side=both`, { responseType: 'blob' });
      setPreviewBlobUrl(URL.createObjectURL(res.data));
    } catch (err) {
      notify && notify('error', 'Failed to render ID Card preview image');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDownloadPdf = async (card) => {
    try {
      const res = await api.get(`/v1/id-cards/${card.id}/pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${card.card_number || 'SRC-ID-CARD'}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch (err) {
      notify && notify('error', 'PDF download failed');
    }
  };

  const handlePrintCard = async (card) => {
    if (typeof window === 'undefined' || !window.posDesktop?.printHtml) {
      return handleDownloadPdf(card);
    }
    try {
      const res = await api.get(`/v1/id-cards/${card.id}/png?side=both`, { responseType: 'blob' });
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.readAsDataURL(res.data);
      });
      const html = `<!doctype html><html><body style="margin:0;padding:12px;text-align:center;font-family:sans-serif;">
        <img src="${dataUrl}" style="max-width:100%;height:auto;" />
      </body></html>`;
      window.posDesktop.printHtml({ html, silent: false, copies: 1, pageType: 'a4' });
    } catch (err) {
      notify && notify('error', 'Failed to print CR80 ID card');
    }
  };

  const handleCardAction = async (card, action) => {
    try {
      if (action === 'suspend' || action === 'activate' || action === 'revoke') {
        const nextStatus = action === 'activate' ? 'active' : action === 'suspend' ? 'suspended' : 'revoked';
        await api.patch(`/v1/id-cards/${card.id}/status`, { status: nextStatus, reason: `Desktop POS: ${nextStatus}` });
        notify && notify('success', `Card ${card.card_number} marked ${nextStatus}`);
      } else if (action === 'renew') {
        await api.post(`/v1/id-cards/${card.id}/renew`, { months: 24 });
        notify && notify('success', `Card ${card.card_number} renewed`);
      } else if (action === 'replace') {
        await api.post(`/v1/id-cards/${card.id}/replace`, { reason: 'Replaced via Desktop POS' });
        notify && notify('success', `Replacement ID Card issued for ${card.employee_name || card.card_number}`);
      }
      await loadAll();
    } catch (err) {
      notify && notify('error', err.response?.data?.message || `Action ${action} failed`);
    }
  };

  const handleVerifyScan = async (e) => {
    e.preventDefault();
    const val = scanInput.trim();
    if (!val) return;
    setLoading(true);
    setScanError('');
    setScanResult(null);
    try {
      const endpoint = val.toUpperCase().startsWith('SRCL-') || val.toUpperCase().startsWith('SRC-ID-')
        ? '/v1/id-cards/verify/barcode'
        : '/v1/id-cards/verify/qr';
      const payload = endpoint.endsWith('barcode') ? { barcode: val } : { qr_payload: val };
      const res = await api.post(endpoint, payload);
      setScanResult(res.data);
    } catch (err) {
      setScanError(err.response?.data?.message || 'Card not found or invalid');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Sub-navigation + Toolbar */}
      <div className="card" style={{ padding: 12, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className={subTab === 'employees' ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setSubTab('employees')}>
            <BadgeCheck size={14} /> Employees ({employees.length})
          </button>
          <button type="button" className={subTab === 'cards' ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setSubTab('cards')}>
            <CreditCard size={14} /> Issued ID Cards ({cards.length})
          </button>
          <button type="button" className={subTab === 'verify' ? 'btn btn-navy' : 'btn btn-outline'} onClick={() => setSubTab('verify')}>
            <QrCode size={14} /> Verify ID Card
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', width: 220 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
            <input
              className="input"
              style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6 }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadAll()}
              placeholder="Search name, EMP code, card..."
            />
          </div>
          <button type="button" className="btn btn-outline" onClick={loadAll} disabled={loading}>
            <RefreshCw size={14} /> {loading ? 'Syncing...' : 'Refresh'}
          </button>
          <button type="button" className="btn btn-gold" onClick={() => setShowRegister(true)}>
            <UserPlus size={14} /> + Register Employee
          </button>
        </div>
      </div>

      {/* EMPLOYEES LIST */}
      {subTab === 'employees' && (
        <div className="card" style={{ padding: 14, overflowX: 'auto' }}>
          <table className="pos-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Code & Category</th>
                <th>Department / Branch</th>
                <th>Contact</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((emp) => (
                <tr key={emp.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {emp.profile_photo_url ? (
                        <img src={resolveImageUrl(emp.profile_photo_url)} alt={emp.name} style={{ width: 34, height: 34, borderRadius: 8, objectFit: 'cover' }} />
                      ) : (
                        <div style={{ width: 34, height: 34, borderRadius: 8, background: '#111317', color: '#E6C17A', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>
                          {(emp.name || 'E').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <strong>{emp.name}</strong>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{emp.designation || emp.role}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="badge badge-obsidian">{emp.employee_code || `EMP-${emp.id}`}</span>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{emp.employee_category || 'Staff'}</div>
                  </td>
                  <td style={{ fontSize: 12 }}>
                    <div>{emp.department || '-'}</div>
                    <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{emp.branch_name || 'Main Branch'}</div>
                  </td>
                  <td style={{ fontSize: 12 }}>
                    <div>{emp.phone || '-'}</div>
                    <div style={{ color: 'var(--text-muted)', fontSize: 11 }}>{emp.email || ''}</div>
                  </td>
                  <td>
                    <span className={`badge ${emp.employment_status === 'active' && !emp.is_banned ? 'badge-green' : 'badge-red'}`}>
                      {emp.is_banned ? 'Suspended' : (emp.employment_status || 'active')}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                      <label className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 11, cursor: 'pointer' }} title="Upload Photo">
                        <Upload size={12} /> Photo
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => handlePhotoUpload(emp.id, e.target.files?.[0])}
                        />
                      </label>
                      <button
                        type="button"
                        className="btn btn-navy"
                        style={{ padding: '4px 9px', fontSize: 11 }}
                        onClick={() => {
                          setGenEmp(emp);
                          setGenCategoryId(categories[0]?.id || '');
                          setGenTemplateId(templates[0]?.id || '');
                        }}
                      >
                        <Plus size={12} /> Issue ID Card
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!employees.length && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No employees found matching filter. Click "+ Register Employee" to onboard staff centrally.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ISSUED ID CARDS LIST */}
      {subTab === 'cards' && (
        <div className="card" style={{ padding: 14, overflowX: 'auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>Official CR80 ID Cards (Centralized Ledger)</div>
            <select className="select" style={{ width: 160 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="revoked">Revoked</option>
              <option value="expired">Expired</option>
            </select>
          </div>
          <table className="pos-table">
            <thead>
              <tr>
                <th>Card Number</th>
                <th>Employee</th>
                <th>Category</th>
                <th>Validity</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Operations</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.card_number}</strong>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.barcode_value}</div>
                  </td>
                  <td>
                    <strong>{c.employee_name || c.full_name}</strong>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{c.employee_code}</div>
                  </td>
                  <td>{c.category_name || c.card_type || 'Employee ID'}</td>
                  <td style={{ fontSize: 11.5 }}>
                    <div>Issued: {c.issue_date ? new Date(c.issue_date).toLocaleDateString('en-IN') : '-'}</div>
                    <div>Expiry: {c.expiry_date ? new Date(c.expiry_date).toLocaleDateString('en-IN') : '-'}</div>
                  </td>
                  <td>
                    <span className={`badge ${c.status === 'active' ? 'badge-green' : c.status === 'suspended' ? 'badge-amber' : 'badge-red'}`}>
                      {c.status}
                    </span>
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 5, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <button type="button" className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => openCardPreview(c)}>
                        <Eye size={12} /> Preview
                      </button>
                      <button type="button" className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => handlePrintCard(c)}>
                        <Printer size={12} /> Print
                      </button>
                      <button type="button" className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => handleDownloadPdf(c)}>
                        <Download size={12} /> PDF
                      </button>
                      {c.status === 'active' ? (
                        <button type="button" className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => handleCardAction(c, 'suspend')}>
                          Suspend
                        </button>
                      ) : c.status === 'suspended' ? (
                        <button type="button" className="btn btn-green" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => handleCardAction(c, 'activate')}>
                          Activate
                        </button>
                      ) : null}
                      <button type="button" className="btn btn-navy" style={{ padding: '4px 8px', fontSize: 11 }} onClick={() => handleCardAction(c, 'replace')}>
                        Replace
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!cards.length && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    No ID cards found for this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* VERIFY ID CARD TAB */}
      {subTab === 'verify' && (
        <div className="card" style={{ padding: 18, maxWidth: 680 }}>
          <h3 style={{ fontSize: 15, fontWeight: 800, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldCheck size={17} /> Instant Central ID Card Verification
          </h3>
          <form onSubmit={handleVerifyScan} style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
            <input
              className="input"
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Scan or enter ID Card Number, Barcode (SRCL-...), or QR URL/Token..."
            />
            <button type="submit" className="btn btn-navy" disabled={loading}>
              {loading ? 'Checking...' : 'Verify Now'}
            </button>
          </form>
          {scanError && <div style={{ padding: 10, borderRadius: 8, background: '#FEE2E2', color: '#991B1B', fontSize: 12.5, fontWeight: 600 }}>{scanError}</div>}
          {scanResult && (
            <div style={{ padding: 14, borderRadius: 12, background: scanResult.valid ? '#ECFDF5' : '#FEF2F2', border: `1px solid ${scanResult.valid ? '#A7F3D0' : '#FECACA'}` }}>
              <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 6 }}>
                <CheckCircle2 size={16} /> Result: {(scanResult.result || (scanResult.valid ? 'VALID' : 'INVALID')).toUpperCase()}
              </div>
              <div style={{ fontSize: 12.5 }}>
                {scanResult.message}
              </div>
              {scanResult.employee && (
                <div style={{ marginTop: 8, fontSize: 12 }}>
                  <strong>{scanResult.employee.name}</strong> ({scanResult.employee.employee_code}) · {scanResult.employee.designation} · {scanResult.employee.department} · Card {scanResult.card?.card_number}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* REGISTER EMPLOYEE MODAL */}
      {showRegister && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 999, background: 'rgba(17,19,23,0.68)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form className="card" onSubmit={handleRegisterSubmit} style={{ width: '100%', maxWidth: 560, maxHeight: '90vh', overflowY: 'auto', padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16, fontWeight: 800 }}>Register Central Employee</h3>
              <button type="button" className="btn btn-outline" style={{ padding: '4px 8px' }} onClick={() => setShowRegister(false)}><X size={15} /></button>
            </div>
            {dupMatches.length > 0 && (
              <div style={{ padding: 9, borderRadius: 8, background: '#FEF3C7', color: '#92400E', fontSize: 12, marginBottom: 10 }}>
                Possible duplicate found: {dupMatches.map((m) => `${m.name} (${m.phone || m.email})`).join(', ')}
              </div>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div><label style={{ fontSize: 11.5, fontWeight: 700 }}>Full Name *</label><input className="input" required value={form.name} onBlur={handleCheckDuplicate} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div><label style={{ fontSize: 11.5, fontWeight: 700 }}>Mobile Number *</label><input className="input" required value={form.phone} onBlur={handleCheckDuplicate} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
              <div><label style={{ fontSize: 11.5, fontWeight: 700 }}>Email</label><input type="email" className="input" value={form.email} onBlur={handleCheckDuplicate} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
              <div><label style={{ fontSize: 11.5, fontWeight: 700 }}>Department</label><input className="input" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></div>
              <div><label style={{ fontSize: 11.5, fontWeight: 700 }}>Designation</label><input className="input" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></div>
              <div><label style={{ fontSize: 11.5, fontWeight: 700 }}>Branch</label><input className="input" value={form.branch_name} onChange={(e) => setForm({ ...form, branch_name: e.target.value })} /></div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700 }}>Role</label>
                <select className="select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="employee">Employee</option>
                  <option value="cashier">Cashier</option>
                  <option value="store_manager">Store Manager</option>
                  <option value="inventory_manager">Inventory Manager</option>
                </select>
              </div>
              <div><label style={{ fontSize: 11.5, fontWeight: 700 }}>Blood Group</label><input className="input" placeholder="e.g. O+" value={form.blood_group} onChange={(e) => setForm({ ...form, blood_group: e.target.value })} /></div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-outline" onClick={() => setShowRegister(false)}>Cancel</button>
              <button type="submit" className="btn btn-gold" disabled={loading}>{loading ? 'Saving...' : 'Save Employee'}</button>
            </div>
          </form>
        </div>
      )}

      {/* ISSUE ID CARD MODAL */}
      {genEmp && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 999, background: 'rgba(17,19,23,0.68)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <form className="card" onSubmit={handleGenerateCard} style={{ width: '100%', maxWidth: 420, padding: 18 }}>
            <h3 style={{ fontSize: 16, fontWeight: 800, marginBottom: 8 }}>Issue ID Card — {genEmp.name}</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700 }}>ID Card Category</label>
                <select className="select" value={genCategoryId} onChange={(e) => setGenCategoryId(e.target.value)}>
                  {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, fontWeight: 700 }}>CR80 Card Template</label>
                <select className="select" value={genTemplateId} onChange={(e) => setGenTemplateId(e.target.value)}>
                  {templates.map((tpl) => <option key={tpl.id} value={tpl.id}>{tpl.name}</option>)}
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-outline" onClick={() => setGenEmp(null)}>Cancel</button>
              <button type="submit" className="btn btn-gold" disabled={loading}>{loading ? 'Generating...' : 'Generate CR80 Card'}</button>
            </div>
          </form>
        </div>
      )}

      {/* DUAL-SIDE CR80 CARD PREVIEW MODAL */}
      {previewCard && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 999, background: 'rgba(17,19,23,0.78)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
          <div className="card" style={{ width: '100%', maxWidth: 740, padding: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ fontSize: 16, fontWeight: 800 }}>CR80 Dual-Side Preview — {previewCard.card_number}</h3>
              <button type="button" className="btn btn-outline" style={{ padding: '4px 8px' }} onClick={() => setPreviewCard(null)}><X size={15} /></button>
            </div>
            <div style={{ textAlign: 'center', minHeight: 220, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-subtle)', borderRadius: 12, padding: 12 }}>
              {previewLoading ? (
                <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Rendering high-resolution CR80 front & back preview...</div>
              ) : previewBlobUrl ? (
                <img src={previewBlobUrl} alt={previewCard.card_number} style={{ maxWidth: '100%', maxHeight: 380, borderRadius: 8 }} />
              ) : (
                <div style={{ fontSize: 13, color: '#DC2626' }}>Preview unavailable</div>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
              <button type="button" className="btn btn-outline" onClick={() => handleDownloadPdf(previewCard)}><Download size={14} /> Download Print PDF</button>
              <button type="button" className="btn btn-navy" onClick={() => handlePrintCard(previewCard)}><Printer size={14} /> Print Card</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
