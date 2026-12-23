import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Search, Plus, X, Pencil, ChevronLeft, ChevronRight, Camera,
  User, ShieldCheck, Store, Hash, Ban, CheckCircle, Trash2,
  Building2, CreditCard, BadgePercent, Users, Upload, Loader2, Eye,
  Mail, Send,
} from 'lucide-react';
import api from '../../../utils/api';
import toast from 'react-hot-toast';
import { useAuth } from '../../../context/AuthContext';
import CardPreviewModal from '../../../components/idcards/CardPreviewModal';

const AdminIdCardManagement = lazy(() => import('../AdminIdCardManagement'));
const AdminEmployeePrivileges = lazy(() => import('../AdminEmployeePrivileges'));
const AdminEmployeeCommunications = lazy(() => import('../AdminEmployeeCommunications'));

const ROLE_OPTIONS = [
  'cashier', 'store_manager', 'warehouse_manager',
  'accountant', 'employee', 'store_admin', 'business_owner',
];

const ROLE_BADGE = {
  cashier:           'bg-emerald-50 text-emerald-700 border-emerald-200',
  store_manager:     'bg-blue-50 text-blue-700 border-blue-200',
  warehouse_manager: 'bg-violet-50 text-violet-700 border-violet-200',
  accountant:        'bg-amber-50 text-amber-800 border-amber-200',
  employee:          'bg-slate-100 text-slate-700 border-slate-200',
  store_admin:       'bg-indigo-50 text-indigo-700 border-indigo-200',
  business_owner:    'bg-rose-50 text-rose-700 border-rose-200',
};

const roleLabel = (r) =>
  r ? r.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '';

const BLANK_FORM = {
  name: '',
  email: '',
  phone: '',
  role: 'employee',
  business_id: '',
  store_id: '',
  warehouse_id: '',
  employee_code: '',
  password: '',
  department: '',
  designation: '',
  branch_name: 'Main Branch',
  employee_category: 'Employee ID',
  joining_date: '',
  date_of_birth: '',
  gender: '',
  blood_group: '',
  residential_address: '',
  emergency_contact: '',
  employment_status: 'active',
  id_photo_url: '',
};

const SuiteLoader = () => (
  <div className="space-y-3 py-4">
    <div className="h-24 rounded-2xl bg-slate-200/70 animate-pulse" />
    <div className="h-64 rounded-2xl bg-slate-100 animate-pulse" />
  </div>
);

export default function AdminEmployees() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin' || user?.role === 'admin';

  const [sectionTab, setSectionTab] = useState('directory'); // directory | id-cards | privileges

  // List state
  const [employees, setEmployees] = useState([]);
  const [total, setTotal]         = useState(0);
  const [loading, setLoading]     = useState(true);
  const [page, setPage]           = useState(1);
  const [limit]                   = useState(20);
  const [search, setSearch]       = useState('');
  const debounceRef               = useRef(null);

  // Panel / Drawer state
  const [showPanel, setShowPanel]   = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [form, setForm]             = useState(BLANK_FORM);
  const [saving, setSaving]         = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [rowUploadingId, setRowUploadingId] = useState(null);

  // Preview active ID card modal
  const [previewCard, setPreviewCard] = useState(null);

  // Data for selects
  const [businesses, setBusinesses]                 = useState([]);
  const [stores, setStores]                         = useState([]);
  const [warehouses, setWarehouses]                 = useState([]);
  const [filteredStores, setFilteredStores]         = useState([]);
  const [filteredWarehouses, setFilteredWarehouses] = useState([]);

  useEffect(() => {
    if (isSuperAdmin) {
      api.get('/erp/businesses').then((r) => setBusinesses(r.data.businesses || [])).catch(() => {});
    }
    api.get('/erp/stores').then((r) => setStores(r.data.stores || [])).catch(() => {});
    api.get('/erp/warehouses').then((r) => setWarehouses(r.data.warehouses || [])).catch(() => {});
  }, [isSuperAdmin]);

  useEffect(() => {
    if (!isSuperAdmin) {
      setFilteredStores(stores);
      setFilteredWarehouses(warehouses);
      return;
    }
    if (!form.business_id) {
      setFilteredStores(stores);
      setFilteredWarehouses(warehouses);
    } else {
      const bid = parseInt(form.business_id, 10);
      setFilteredStores(stores.filter((s) => s.business_id === bid));
      setFilteredWarehouses(warehouses.filter((w) => w.business_id === bid));
    }
  }, [form.business_id, stores, warehouses, isSuperAdmin]);

  const fetchEmployees = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ page, limit });
      if (search) p.set('search', search);
      const res = await api.get(`/erp/employees?${p}`);
      setEmployees(res.data.employees || []);
      setTotal(res.data.total || 0);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load employees');
    } finally {
      setLoading(false);
    }
  }, [page, limit, search]);

  useEffect(() => {
    if (sectionTab === 'directory') {
      fetchEmployees();
    }
  }, [fetchEmployees, sectionTab]);

  const handleSearch = (val) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setSearch(val);
      setPage(1);
    }, 280);
  };

  const openAdd = () => {
    setEditTarget(null);
    setForm({
      ...BLANK_FORM,
      business_id: !isSuperAdmin && user?.business_id ? String(user.business_id) : (businesses[0]?.id ? String(businesses[0].id) : ''),
    });
    setShowPanel(true);
  };

  const openEdit = (emp) => {
    setEditTarget(emp);
    setForm({
      name:                emp.name          || '',
      email:               emp.email         || '',
      phone:               emp.phone         || '',
      role:                emp.role          || 'employee',
      business_id:         emp.business_id   ? String(emp.business_id)   : '',
      store_id:            emp.store_id      ? String(emp.store_id)      : '',
      warehouse_id:        emp.warehouse_id  ? String(emp.warehouse_id)  : '',
      employee_code:       emp.employee_code || '',
      password:            '',
      department:          emp.department || '',
      designation:         emp.designation || '',
      branch_name:         emp.branch_name || emp.store_name || 'Main Branch',
      employee_category:   emp.employee_category || 'Employee ID',
      joining_date:        emp.joining_date ? String(emp.joining_date).slice(0, 10) : '',
      date_of_birth:       emp.date_of_birth ? String(emp.date_of_birth).slice(0, 10) : '',
      gender:              emp.gender || '',
      blood_group:         emp.blood_group || '',
      residential_address: emp.residential_address || '',
      emergency_contact:   emp.emergency_contact || '',
      employment_status:   emp.employment_status || (emp.is_banned ? 'suspended' : 'active'),
      id_photo_url:        emp.photo_url || emp.id_photo_url || emp.avatar_url || '',
    });
    setShowPanel(true);
  };

  const closePanel = () => {
    setShowPanel(false);
    setEditTarget(null);
  };

  const f = (v) => setForm((p) => ({ ...p, ...v }));

  const handleDrawerPhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error('Photo must be under 5 MB');
    setUploadingPhoto(true);
    try {
      if (editTarget?.id) {
        const fd = new FormData();
        fd.append('photo', file);
        const res = await api.post(`/v1/employees/${editTarget.id}/photo`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        f({ id_photo_url: res.data.photo_url });
        toast.success('Employee & ID Card photo updated!');
        fetchEmployees();
      } else {
        const fd = new FormData();
        fd.append('file', file);
        const res = await api.post('/v1/id-cards/upload-asset', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
        f({ id_photo_url: res.data.url });
        toast.success('Employee photo uploaded & ready');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Photo upload failed');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleDrawerPhotoRemove = async () => {
    if (editTarget?.id) {
      setUploadingPhoto(true);
      try {
        await api.post(`/v1/employees/${editTarget.id}/photo`, { remove_photo: true });
        f({ id_photo_url: '' });
        toast.success('Employee photo removed');
        fetchEmployees();
      } catch (err) {
        toast.error(err.response?.data?.message || 'Failed to remove photo');
      } finally {
        setUploadingPhoto(false);
      }
    } else {
      f({ id_photo_url: '' });
    }
  };

  const handleRowPhotoUpload = async (emp, file) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast.error('Photo must be under 5 MB');
    setRowUploadingId(emp.id);
    try {
      const fd = new FormData();
      fd.append('photo', file);
      await api.post(`/v1/employees/${emp.id}/photo`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success(`Updated portrait photo for ${emp.name}`);
      fetchEmployees();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Photo upload failed');
    } finally {
      setRowUploadingId(null);
    }
  };

  const handleDelete = async (emp) => {
    if (!window.confirm(`Delete employee "${emp.name}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/erp/employees/${emp.id}`);
      toast.success('Employee deleted');
      fetchEmployees();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete failed');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim())  return toast.error('Name is required');
    if (!form.email.trim()) return toast.error('Email is required');
    if (isSuperAdmin && !editTarget && !form.business_id) {
      return toast.error('Please select a business for this employee');
    }

    setSaving(true);
    try {
      const payload = {
        name:                form.name.trim(),
        email:               form.email.trim(),
        phone:               form.phone.trim() || undefined,
        role:                form.role,
        store_id:            form.store_id ? parseInt(form.store_id, 10) : undefined,
        warehouse_id:        form.warehouse_id ? parseInt(form.warehouse_id, 10) : undefined,
        employee_code:       form.employee_code.trim() || undefined,
        department:          form.department.trim() || undefined,
        designation:         form.designation.trim() || undefined,
        branch_name:         form.branch_name.trim() || undefined,
        employee_category:   form.employee_category || undefined,
        joining_date:        form.joining_date || undefined,
        date_of_birth:       form.date_of_birth || undefined,
        gender:              form.gender || undefined,
        blood_group:         form.blood_group || undefined,
        residential_address: form.residential_address.trim() || undefined,
        emergency_contact:   form.emergency_contact.trim() || undefined,
        employment_status:   form.employment_status || 'active',
        is_banned:           form.employment_status === 'suspended' || form.employment_status === 'terminated',
        id_photo_url:        form.id_photo_url || '',
        avatar_url:          form.id_photo_url || '',
      };

      if (isSuperAdmin && form.business_id) {
        payload.business_id = parseInt(form.business_id, 10);
      }

      if (editTarget) {
        await api.put(`/erp/employees/${editTarget.id}`, payload);
        toast.success('Employee profile updated across Website & POS');
      } else {
        if (form.password.trim()) payload.password = form.password.trim();
        await api.post('/erp/employees', payload);
        toast.success('Employee onboarded & welcome email sent');
      }
      closePanel();
      fetchEmployees();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save employee');
    } finally {
      setSaving(false);
    }
  };

  const openCardModalForEmployee = async (emp) => {
    if (!emp.active_card_id) {
      setSectionTab('id-cards');
      return;
    }
    try {
      const res = await api.get(`/v1/id-cards/${emp.active_card_id}`);
      if (res.data?.card) setPreviewCard(res.data.card);
      else setSectionTab('id-cards');
    } catch {
      setSectionTab('id-cards');
    }
  };

  const handleSendEmployeeIdCard = async (emp) => {
    try {
      const res = await api.post('/v1/employees/communications/send-id-card', {
        employee_id: emp.id,
        card_id: emp.active_card_id || undefined,
      });
      const del = res.data?.delivery || {};
      toast.success(`ID Card sent to ${emp.name} — Email: ${del.email?.sent ? 'Sent' : (del.email?.reason || 'Skipped')}, WhatsApp: ${del.whatsapp?.sent ? 'Sent' : (del.whatsapp?.reason || 'Skipped')}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send ID Card');
    }
  };

  const totalPages = Math.ceil(total / limit);

  return (
    <div className="space-y-5">
      {/* Luxury Workforce Suite Header */}
      <div className="bg-gradient-to-r from-[#112239] via-[#1B2F4D] to-[#112239] rounded-2xl p-5 text-white shadow-lg border border-[#C9A96E]/35 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#E6D5BE]">
            Shri Ram Clothings • Workforce, Identity &amp; Privilege Suite
          </div>
          <h1 className="text-xl font-extrabold mt-0.5 flex items-center gap-2">
            <Users className="w-5 h-5 text-[#E6D5BE]" /> Employee Operations Hub
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            Manage staff profiles, portrait &amp; ID photos, official CR80 ID cards, and Flat 20% Employee Privileges from one unified console.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSectionTab('id-cards')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              sectionTab === 'id-cards' ? 'bg-[#C9A96E] text-[#112239]' : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" /> ID Card Studio
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('privileges')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              sectionTab === 'privileges' ? 'bg-[#C9A96E] text-[#112239]' : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            <BadgePercent className="w-3.5 h-3.5" /> Employee Privileges
          </button>
          <button
            type="button"
            onClick={() => setSectionTab('communications')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition ${
              sectionTab === 'communications' ? 'bg-[#C9A96E] text-[#112239]' : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
          >
            <Mail className="w-3.5 h-3.5" /> Email &amp; WhatsApp
          </button>
          <button
            type="button"
            onClick={() => { setSectionTab('directory'); openAdd(); }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C9A96E] hover:bg-[#E6D5BE] text-[#112239] text-xs font-extrabold shadow"
          >
            <Plus className="w-4 h-4" /> Add Employee
          </button>
        </div>
      </div>

      {/* Primary Section Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
        {[
          { key: 'directory',      label: `Employees & Photos (${total})`, icon: Users },
          { key: 'id-cards',       label: 'ID Card Management',            icon: CreditCard },
          { key: 'privileges',     label: 'Employee Privilege (20% OFF)',  icon: BadgePercent },
          { key: 'communications', label: 'Notices, Email & WhatsApp',     icon: Mail },
        ].map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setSectionTab(key)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition ${
              sectionTab === key
                ? 'bg-[#112239] text-white shadow'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Icon className={`w-4 h-4 ${sectionTab === key ? 'text-[#E6D5BE]' : 'text-slate-400'}`} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: EMPLOYEES & PHOTO PROFILES */}
      {sectionTab === 'directory' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                defaultValue=""
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search by name, email, mobile, code, department…"
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs outline-none focus:border-[#112239]"
              />
            </div>
            <div className="text-xs text-slate-500">
              Showing <strong className="text-slate-800">{employees.length}</strong> of <strong className="text-slate-800">{total}</strong> employees
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* Employee Table */}
            <div className={`${showPanel ? 'xl:col-span-7' : 'xl:col-span-12'} bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden`}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[10.5px]">
                      <th className="p-3.5">Employee &amp; Photo</th>
                      <th className="p-3.5">Role &amp; Branch</th>
                      <th className="p-3.5">Dept &amp; Designation</th>
                      <th className="p-3.5">Code &amp; ID Card</th>
                      <th className="p-3.5">Privilege &amp; Status</th>
                      <th className="p-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      Array.from({ length: 6 }).map((_, i) => (
                        <tr key={i}>
                          <td colSpan={6} className="p-3">
                            <div className="h-9 rounded-xl bg-slate-100 animate-pulse" />
                          </td>
                        </tr>
                      ))
                    ) : employees.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-12 text-center text-slate-400">
                          No employees found. Click <strong>Add Employee</strong> to create a staff profile.
                        </td>
                      </tr>
                    ) : employees.map((emp) => {
                      const badgeCls = ROLE_BADGE[emp.role] || ROLE_BADGE.employee;
                      const photo = emp.photo_url || emp.id_photo_url || emp.avatar_url;
                      return (
                        <tr key={emp.id} className="border-b border-slate-100 hover:bg-slate-50/80 transition">
                          <td className="p-3.5">
                            <div className="flex items-center gap-3">
                              <div className="relative shrink-0">
                                {photo ? (
                                  <img
                                    src={photo}
                                    alt={emp.name}
                                    className="w-10 h-10 rounded-xl object-cover border border-slate-200 bg-slate-100"
                                  />
                                ) : (
                                  <div className="w-10 h-10 rounded-xl bg-[#112239] text-[#E6D5BE] font-extrabold text-xs flex items-center justify-center border border-[#C9A96E]/40">
                                    {String(emp.name || 'E').slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <label
                                  title="Upload / Update Portrait & ID Photo"
                                  className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-[#C9A96E] text-[#112239] flex items-center justify-center cursor-pointer shadow border border-white hover:bg-[#E6D5BE]"
                                >
                                  {rowUploadingId === emp.id ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : <Camera className="w-2.5 h-2.5" />}
                                  <input
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp"
                                    className="hidden"
                                    onChange={(e) => handleRowPhotoUpload(emp, e.target.files?.[0])}
                                  />
                                </label>
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 truncate">{emp.name}</div>
                                <div className="text-[11px] text-slate-500 truncate">{emp.email}</div>
                                <div className="text-[11px] text-slate-400">{emp.phone || '—'}</div>
                              </div>
                            </div>
                          </td>

                          <td className="p-3.5 whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${badgeCls}`}>
                              <ShieldCheck className="w-3 h-3" /> {roleLabel(emp.role)}
                            </span>
                            <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-1">
                              <Store className="w-3 h-3 text-slate-400" />
                              {emp.store_name || emp.warehouse_name || emp.branch_name || 'Main Branch'}
                            </div>
                          </td>

                          <td className="p-3.5">
                            <div className="font-semibold text-slate-800">{emp.designation || roleLabel(emp.role)}</div>
                            <div className="text-[11px] text-slate-500">{emp.department || 'General'}</div>
                          </td>

                          <td className="p-3.5 whitespace-nowrap">
                            <div className="font-mono font-bold text-[#112239] flex items-center gap-1">
                              <Hash className="w-3 h-3 text-slate-400" /> {emp.employee_code || `EMP-${emp.id}`}
                            </div>
                            <div className="mt-1">
                              {emp.active_card_number ? (
                                <button
                                  type="button"
                                  onClick={() => openCardModalForEmployee(emp)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-[#112239] hover:text-white text-[10.5px] font-mono font-bold text-slate-700 transition"
                                >
                                  <CreditCard className="w-3 h-3" /> {emp.active_card_number}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setSectionTab('id-cards')}
                                  className="text-[11px] text-[#8c6d46] font-semibold hover:underline"
                                >
                                  + Issue ID Card
                                </button>
                              )}
                            </div>
                          </td>

                          <td className="p-3.5 whitespace-nowrap">
                            <div className="flex flex-col gap-1 items-start">
                              {emp.is_banned ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10.5px] font-bold">
                                  <Ban className="w-3 h-3" /> Suspended
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-bold">
                                  <CheckCircle className="w-3 h-3" /> Active
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => setSectionTab('privileges')}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  emp.employee_privilege_suspended
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-[#112239]/10 text-[#112239]'
                                }`}
                              >
                                <BadgePercent className="w-3 h-3" />
                                {emp.employee_privilege_suspended
                                  ? 'Privilege Paused'
                                  : `Flat ${emp.employee_privilege_discount_override ?? 20}% OFF`}
                              </button>
                            </div>
                          </td>

                          <td className="p-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <label
                                title="Upload / Update Photo"
                                className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Camera className="w-3.5 h-3.5" />
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  className="hidden"
                                  onChange={(e) => handleRowPhotoUpload(emp, e.target.files?.[0])}
                                />
                              </label>
                              {emp.active_card_id && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleSendEmployeeIdCard(emp)}
                                    title="Send ID Card PDF via Email & WhatsApp"
                                    className="w-8 h-8 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-600 hover:text-white text-emerald-700 inline-flex items-center justify-center transition"
                                  >
                                    <Send className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openCardModalForEmployee(emp)}
                                    title="Preview CR80 ID Card"
                                    className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-[#112239] hover:text-white text-slate-700 inline-flex items-center justify-center transition"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => openEdit(emp)}
                                title="Edit Employee Profile"
                                className="w-8 h-8 rounded-lg bg-amber-50 hover:bg-amber-100 text-[#8c6d46] inline-flex items-center justify-center"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(emp)}
                                title="Delete Employee"
                                className="w-8 h-8 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 inline-flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs">
                  <span className="text-slate-500">Page {page} of {totalPages}</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1}
                      className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center disabled:opacity-40"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                      let p;
                      if (totalPages <= 5) p = i + 1;
                      else if (page <= 3) p = i + 1;
                      else if (page >= totalPages - 2) p = totalPages - 4 + i;
                      else p = page - 2 + i;
                      return (
                        <button
                          key={p}
                          type="button"
                          onClick={() => setPage(p)}
                          className={`w-8 h-8 rounded-lg border text-xs font-bold ${
                            page === p ? 'bg-[#112239] text-white border-[#112239]' : 'border-slate-200 text-slate-600'
                          }`}
                        >
                          {p}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page === totalPages}
                      className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center disabled:opacity-40"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Slide-In Add / Edit Employee Drawer */}
            {showPanel && (
              <div className="xl:col-span-5 bg-white rounded-2xl border border-[#C9A96E]/50 shadow-lg overflow-hidden">
                <div className="px-5 py-4 bg-[#112239] text-white flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-widest text-[#E6D5BE]">
                      {editTarget ? 'Edit Staff Record' : 'Onboard Staff Member'}
                    </div>
                    <h3 className="text-sm font-extrabold">
                      {editTarget ? `Update ${editTarget.name}` : 'New Employee Profile'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={closePanel}
                    className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs max-h-[760px] overflow-y-auto">
                  {/* Profile & ID Card Photograph Box */}
                  <div className="flex items-center gap-4 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="w-20 h-24 rounded-xl bg-white border-2 border-[#112239]/25 overflow-hidden flex items-center justify-center shrink-0">
                      {form.id_photo_url ? (
                        <img src={form.id_photo_url} alt="Employee Portrait" className="w-full h-full object-cover" />
                      ) : (
                        <User className="w-7 h-7 text-slate-300" />
                      )}
                    </div>
                    <div className="flex-1 space-y-2">
                      <div className="font-bold text-slate-800">Profile &amp; Employee ID Photo</div>
                      <p className="text-[11px] text-slate-500">Syncs automatically to staff profile, CR80 ID cards &amp; POS verification.</p>
                      <div className="flex flex-wrap gap-2">
                        <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#112239] text-white font-bold hover:bg-[#1d3557]">
                          {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 text-[#E6D5BE]" />}
                          <span>{uploadingPhoto ? 'Uploading…' : form.id_photo_url ? 'Update Photo' : 'Upload Photo'}</span>
                          <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleDrawerPhotoUpload} />
                        </label>
                        {form.id_photo_url && (
                          <button
                            type="button"
                            disabled={uploadingPhoto}
                            onClick={handleDrawerPhotoRemove}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 font-semibold hover:bg-rose-100"
                          >
                            <Trash2 className="w-3 h-3" /> Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {isSuperAdmin && (
                    <div>
                      <label className="font-bold text-[#8c6d46] flex items-center gap-1 mb-1">
                        <Building2 className="w-3.5 h-3.5" /> Business *
                      </label>
                      <select
                        required={!editTarget}
                        value={form.business_id}
                        onChange={(e) => f({ business_id: e.target.value, store_id: '', warehouse_id: '' })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none"
                      >
                        <option value="">— Select Business —</option>
                        {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                      </select>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Full Name *</label>
                      <input required value={form.name} onChange={(e) => f({ name: e.target.value })} placeholder="Full Name" className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none" />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Employee Code</label>
                      <input value={form.employee_code} onChange={(e) => f({ employee_code: e.target.value.toUpperCase() })} placeholder="EMP-00001" className="w-full px-3 py-2 rounded-xl border border-slate-300 uppercase outline-none" />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Email *</label>
                      <input
                        required
                        type="email"
                        value={form.email}
                        onChange={(e) => f({ email: e.target.value })}
                        disabled={Boolean(editTarget)}
                        placeholder="staff@shriramclothings.in"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-100 outline-none"
                      />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Mobile *</label>
                      <input type="tel" value={form.phone} onChange={(e) => f({ phone: e.target.value })} placeholder="+91 98765 43210" className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none" />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Role *</label>
                      <select required value={form.role} onChange={(e) => f({ role: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none">
                        {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Employment Status</label>
                      <select value={form.employment_status} onChange={(e) => f({ employment_status: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none">
                        <option value="active">Active</option>
                        <option value="suspended">Suspended / Restricted</option>
                        <option value="terminated">Terminated</option>
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Department</label>
                      <input value={form.department} onChange={(e) => f({ department: e.target.value })} placeholder="Retail Sales, Warehouse…" className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none" />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Designation</label>
                      <input value={form.designation} onChange={(e) => f({ designation: e.target.value })} placeholder="Sales Executive, Cashier…" className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none" />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Branch Name</label>
                      <input value={form.branch_name} onChange={(e) => f({ branch_name: e.target.value })} placeholder="Main Branch" className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none" />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Store Assignment</label>
                      <select value={form.store_id} onChange={(e) => f({ store_id: e.target.value, warehouse_id: '' })} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none">
                        <option value="">No Store</option>
                        {(isSuperAdmin ? filteredStores : stores).map((s) => (
                          <option key={s.id} value={s.id}>{s.name}{s.store_code ? ` (${s.store_code})` : ''}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Warehouse Assignment</label>
                      <select value={form.warehouse_id} onChange={(e) => f({ warehouse_id: e.target.value, store_id: '' })} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white outline-none">
                        <option value="">No Warehouse</option>
                        {(isSuperAdmin ? filteredWarehouses : warehouses).map((w) => (
                          <option key={w.id} value={w.id}>{w.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Blood Group</label>
                      <input value={form.blood_group} onChange={(e) => f({ blood_group: e.target.value.toUpperCase() })} placeholder="e.g. O+" className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none" />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Joining Date</label>
                      <input type="date" value={form.joining_date} onChange={(e) => f({ joining_date: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none" />
                    </div>
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">Date of Birth</label>
                      <input type="date" value={form.date_of_birth} onChange={(e) => f({ date_of_birth: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none" />
                    </div>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-600 block mb-1">Residential Address</label>
                    <input value={form.residential_address} onChange={(e) => f({ residential_address: e.target.value })} placeholder="City, State" className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none" />
                  </div>

                  {!editTarget && (
                    <div>
                      <label className="font-semibold text-slate-600 block mb-1">
                        Password <span className="font-normal text-slate-400">(leave blank to auto-generate &amp; email)</span>
                      </label>
                      <input type="password" value={form.password} onChange={(e) => f({ password: e.target.value })} placeholder="Min 6 characters" autoComplete="new-password" className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none" />
                    </div>
                  )}

                  <div className="flex gap-2.5 pt-2 border-t border-slate-100">
                    <button
                      type="submit"
                      disabled={saving}
                      className="flex-1 py-2.5 rounded-xl bg-[#112239] hover:bg-[#1d3557] text-white font-extrabold transition disabled:opacity-50"
                    >
                      {saving ? 'Saving…' : editTarget ? 'Save Employee Profile' : 'Create & Onboard Employee'}
                    </button>
                    <button
                      type="button"
                      onClick={closePanel}
                      className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: EMBEDDED ID CARD MANAGEMENT */}
      {sectionTab === 'id-cards' && (
        <Suspense fallback={<SuiteLoader />}>
          <AdminIdCardManagement />
        </Suspense>
      )}

      {/* TAB 3: EMBEDDED EMPLOYEE PRIVILEGES */}
      {sectionTab === 'privileges' && (
        <Suspense fallback={<SuiteLoader />}>
          <AdminEmployeePrivileges />
        </Suspense>
      )}

      {/* TAB 4: EMPLOYEE COMMUNICATIONS & NOTICE BOARD */}
      {sectionTab === 'communications' && (
        <Suspense fallback={<SuiteLoader />}>
          <AdminEmployeeCommunications employees={employees} />
        </Suspense>
      )}

      <CardPreviewModal
        card={previewCard}
        onClose={() => setPreviewCard(null)}
        onUpdated={fetchEmployees}
        sourcePlatform="website_admin"
      />
    </div>
  );
}
