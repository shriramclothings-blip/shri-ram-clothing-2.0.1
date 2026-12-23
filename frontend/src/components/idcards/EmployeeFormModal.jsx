import React, { useEffect, useState } from 'react';
import { X, Upload, AlertTriangle, CheckCircle2, UserPlus, Loader2, Trash2 } from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';

export default function EmployeeFormModal({
  open,
  onClose,
  onSaved,
  initialEmployee = null,
  mandatoryFields = ['name', 'employee_code', 'phone', 'email', 'department', 'designation'],
  categories = [],
  managers = [],
  stores = [],
  sourcePlatform = 'website_admin',
}) {
  const isEdit = Boolean(initialEmployee?.id);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [duplicates, setDuplicates] = useState([]);
  const [form, setForm] = useState({
    name: '',
    employee_code: '',
    email: '',
    phone: '',
    department: '',
    designation: '',
    branch_name: 'Main Branch',
    company_name: 'SHRI RAM CLOTHINGS',
    employee_category: 'Employee ID',
    joining_date: new Date().toISOString().slice(0, 10),
    reporting_manager_id: '',
    employment_status: 'active',
    role: 'employee',
    store_id: '',
    date_of_birth: '',
    gender: '',
    blood_group: '',
    residential_address: '',
    emergency_contact: '',
    id_photo_url: '',
  });

  useEffect(() => {
    if (!open) return;
    setDuplicates([]);
    if (initialEmployee) {
      setForm({
        name: initialEmployee.full_name || initialEmployee.name || '',
        employee_code: initialEmployee.employee_code || '',
        email: initialEmployee.email || '',
        phone: initialEmployee.phone || initialEmployee.mobile || '',
        department: initialEmployee.department || '',
        designation: initialEmployee.designation || '',
        branch_name: initialEmployee.branch_name || 'Main Branch',
        company_name: initialEmployee.company_name || 'SHRI RAM CLOTHINGS',
        employee_category: initialEmployee.employee_category || 'Employee ID',
        joining_date: initialEmployee.joining_date ? String(initialEmployee.joining_date).slice(0, 10) : '',
        reporting_manager_id: initialEmployee.reporting_manager_id || '',
        employment_status: initialEmployee.employment_status || 'active',
        role: initialEmployee.role || 'employee',
        store_id: initialEmployee.store_id || '',
        date_of_birth: initialEmployee.date_of_birth ? String(initialEmployee.date_of_birth).slice(0, 10) : '',
        gender: initialEmployee.gender || '',
        blood_group: initialEmployee.blood_group || '',
        residential_address: initialEmployee.residential_address || '',
        emergency_contact: initialEmployee.emergency_contact || '',
        id_photo_url: initialEmployee.photo_url || initialEmployee.id_photo_url || initialEmployee.avatar_url || '',
      });
    } else {
      setForm({
        name: '',
        employee_code: '',
        email: '',
        phone: '',
        department: '',
        designation: '',
        branch_name: stores[0]?.name || 'Main Branch',
        company_name: 'SHRI RAM CLOTHINGS',
        employee_category: categories[0]?.name || 'Employee ID',
        joining_date: new Date().toISOString().slice(0, 10),
        reporting_manager_id: '',
        employment_status: 'active',
        role: 'employee',
        store_id: stores[0]?.id || '',
        date_of_birth: '',
        gender: '',
        blood_group: '',
        residential_address: '',
        emergency_contact: '',
        id_photo_url: '',
      });
    }
  }, [open, initialEmployee]);

  const isReq = (field) => mandatoryFields.includes(field);

  const runDupCheck = async (nextEmail, nextPhone, nextCode) => {
    if (!nextEmail && !nextPhone && !nextCode) return;
    try {
      const res = await api.post('/v1/employees/check-duplicate', {
        email: nextEmail,
        phone: nextPhone,
        employee_code: nextCode,
        exclude_id: initialEmployee?.id || null,
      });
      setDuplicates(res.data?.matches || []);
    } catch (_) {}
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/v1/id-cards/upload-asset', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setForm((f) => ({ ...f, id_photo_url: res.data.url }));
      toast.success('Profile photo uploaded');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to upload photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { ...form, source_platform: sourcePlatform, remove_photo: !form.id_photo_url };
      if (!payload.reporting_manager_id) payload.reporting_manager_id = null;
      if (!payload.store_id) payload.store_id = null;

      let res;
      if (isEdit) {
        res = await api.put(`/v1/employees/${initialEmployee.id}`, payload);
        toast.success('Employee updated in centralized directory');
      } else {
        res = await api.post('/v1/employees', payload);
        toast.success('Employee registered across Website & POS');
      }
      onSaved?.(res.data.employee);
      onClose?.();
    } catch (err) {
      if (err.response?.status === 409 && err.response?.data?.matches) {
        setDuplicates(err.response.data.matches);
      }
      toast.error(err.response?.data?.message || 'Failed to save employee');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        <div className="px-6 py-4 bg-[#112239] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <UserPlus className="w-5 h-5 text-[#E6D5BE]" />
            <div>
              <h3 className="text-base font-bold">{isEdit ? 'Edit Employee Profile' : 'Register New Employee'}</h3>
              <p className="text-[11px] text-[#E6D5BE]/80">Centralized Shri Ram Clothings Directory (Website, POS & Android)</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-slate-200">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5 text-sm">
          {duplicates.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 text-amber-900 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <div className="font-bold">Potential Duplicate Employee Detected</div>
                {duplicates.map((m) => (
                  <div key={m.id}>
                    <strong>{m.name}</strong> ({m.employee_code || `ID #${m.id}`}) — {m.email} · {m.phone || 'No phone'}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Photo + Core Identity */}
          <div className="flex flex-col sm:flex-row gap-5 items-center sm:items-start bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div className="flex flex-col items-center gap-2 shrink-0">
              <div className="w-24 h-28 rounded-xl border-2 border-[#112239]/30 bg-white overflow-hidden flex items-center justify-center">
                {form.id_photo_url ? (
                  <img src={form.id_photo_url} alt="Profile" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-xs text-slate-400 text-center px-2">Photo{isReq('id_photo_url') ? ' *' : ''}</span>
                )}
              </div>
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#112239] text-white text-xs font-semibold hover:bg-[#1d3557]">
                {uploadingPhoto ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>{uploadingPhoto ? 'Uploading…' : form.id_photo_url ? 'Change Photo' : 'Upload Photo'}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handlePhotoUpload} />
              </label>
              {form.id_photo_url && (
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, id_photo_url: '' }))}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold hover:bg-rose-100"
                >
                  <Trash2 className="w-3 h-3" /> Remove
                </button>
              )}
              <span className="text-[10px] text-slate-400 text-center">JPG, PNG, WebP</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 w-full">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name *</label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Mayur Patel"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:ring-2 focus:ring-[#112239]/30 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Employee ID {isReq('employee_code') ? '*' : '(auto if empty)'}
                </label>
                <input
                  value={form.employee_code}
                  onChange={(e) => setForm({ ...form, employee_code: e.target.value.toUpperCase() })}
                  onBlur={() => runDupCheck(form.email, form.phone, form.employee_code)}
                  placeholder="EMP-00001"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm uppercase outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Email Address *</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  onBlur={() => runDupCheck(form.email, form.phone, form.employee_code)}
                  placeholder="employee@shriramclothings.in"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Mobile Number {isReq('phone') || isReq('mobile') ? '*' : ''}
                </label>
                <input
                  required={isReq('phone') || isReq('mobile')}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  onBlur={() => runDupCheck(form.email, form.phone, form.employee_code)}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                />
              </div>
            </div>
          </div>

          {/* Professional Details */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">Professional & Store Details</h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Company Name</label>
                <input
                  value={form.company_name}
                  onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Department {isReq('department') ? '*' : ''}
                </label>
                <input
                  required={isReq('department')}
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                  placeholder="Sales / Retail / IT & Software / Warehouse"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Designation {isReq('designation') ? '*' : ''}
                </label>
                <input
                  required={isReq('designation')}
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                  placeholder="Store Manager / Cashier / Developer"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Branch / Store {isReq('branch_name') ? '*' : ''}
                </label>
                <input
                  required={isReq('branch_name')}
                  value={form.branch_name}
                  onChange={(e) => setForm({ ...form, branch_name: e.target.value })}
                  placeholder="Main Branch"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Employee Category</label>
                <select
                  value={form.employee_category}
                  onChange={(e) => setForm({ ...form, employee_category: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white outline-none"
                >
                  {(categories.length ? categories : [{ name: 'Employee ID' }, { name: 'Store Staff ID' }, { name: 'Manager ID' }]).map((c) => (
                    <option key={c.name} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Joining Date</label>
                <input
                  type="date"
                  value={form.joining_date}
                  onChange={(e) => setForm({ ...form, joining_date: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Reporting Manager</label>
                <select
                  value={form.reporting_manager_id}
                  onChange={(e) => setForm({ ...form, reporting_manager_id: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white outline-none"
                >
                  <option value="">None / Top Level</option>
                  {managers.filter((m) => m.id !== initialEmployee?.id).map((m) => (
                    <option key={m.id} value={m.id}>{m.full_name || m.name} ({m.designation || m.role})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Employment Status</label>
                <select
                  value={form.employment_status}
                  onChange={(e) => setForm({ ...form, employment_status: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white outline-none"
                >
                  <option value="active">Active</option>
                  <option value="on_leave">On Leave</option>
                  <option value="suspended">Suspended</option>
                  <option value="terminated">Terminated</option>
                  <option value="resigned">Resigned</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">System Access Role</label>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white outline-none"
                >
                  <option value="employee">Employee</option>
                  <option value="cashier">POS Cashier</option>
                  <option value="store_manager">Store Manager</option>
                  <option value="store_admin">Store Admin</option>
                  <option value="warehouse_manager">Warehouse Manager</option>
                  <option value="accountant">Accountant</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            </div>
          </div>

          {/* Personal Details */}
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">Personal & Emergency Information</h4>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Date of Birth {isReq('date_of_birth') ? '*' : ''}
                </label>
                <input
                  type="date"
                  required={isReq('date_of_birth')}
                  value={form.date_of_birth}
                  onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Gender</label>
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white outline-none"
                >
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Blood Group {isReq('blood_group') ? '*' : ''}
                </label>
                <select
                  required={isReq('blood_group')}
                  value={form.blood_group}
                  onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white outline-none"
                >
                  <option value="">Select</option>
                  {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bg) => (
                    <option key={bg} value={bg}>{bg}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Emergency Contact</label>
                <input
                  value={form.emergency_contact}
                  onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })}
                  placeholder="Name / Phone"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                />
              </div>
            </div>
            <div className="mt-3">
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Residential Address {isReq('residential_address') ? '*' : ''}
              </label>
              <textarea
                rows={2}
                required={isReq('residential_address')}
                value={form.residential_address}
                onChange={(e) => setForm({ ...form, residential_address: e.target.value })}
                placeholder="Complete residential address (restricted to authorized HR/Admin)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#112239] text-white font-semibold hover:bg-[#1d3557] disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4 text-[#E6D5BE]" />}
              <span>{saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Register Employee'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
