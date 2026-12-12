import React, { useState, useEffect, useCallback } from 'react';
import DashboardLayout from '../components/layout/DashboardLayout';
import { portalService } from '../services/portal.service';
import { warehouseService } from '../services/warehouse.service';
import toast from 'react-hot-toast';
import { Plus, Pencil, Shield, Search, X } from 'lucide-react';

const ROLE_LABELS = {
  super_admin: 'Super Admin',
  admin: 'Administrator',
  shipment_manager: 'Shipment Manager',
  warehouse_manager: 'Warehouse Manager',
  packing_staff: 'Packing Staff',
  dispatch_staff: 'Dispatch Staff',
  courier_operator: 'Courier Operator',
  delivery_coordinator: 'Delivery Coordinator',
  delivery_personnel: 'Delivery Personnel',
  customer_support: 'Customer Support',
  viewer: 'Viewer',
};

const StaffPage = () => {
  const [staff, setStaff] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'packing_staff',
    phone: '',
    warehouse_id: '',
    department: '',
  });

  const fetchStaff = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await portalService.getStaff();
      if (!error) setStaff(data?.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStaff();
    warehouseService.getWarehouses().then(({ data }) =>
      setWarehouses(data?.data || [])
    );
  }, [fetchStaff]);

  useEffect(() => {
    if (!showForm) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowForm(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showForm]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      email: '',
      password: '',
      role: 'packing_staff',
      phone: '',
      warehouse_id: '',
      department: '',
    });
    setShowForm(true);
  };

  const openEdit = (member) => {
    setEditing(member);
    setForm({
      name: member.name,
      email: member.email,
      password: '',
      role: member.role,
      phone: member.phone || '',
      warehouse_id: member.warehouse_id || '',
      department: member.department || '',
    });
    setShowForm(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        role: form.role,
        phone: form.phone || null,
        warehouse_id: form.warehouse_id ? parseInt(form.warehouse_id) : null,
        department: form.department || null,
      };

      let result;
      if (editing) {
        if (form.password) payload.password = form.password;
        result = await portalService.updateStaff(editing.id, payload);
      } else {
        payload.email = form.email;
        payload.password = form.password;
        result = await portalService.createStaff(payload);
      }

      const { error } = result;
      if (error) {
        toast.error(error.message || 'Failed to save staff');
        return;
      }
      toast.success(editing ? 'Staff updated' : 'Staff created');
      setShowForm(false);
      fetchStaff();
    } finally {
      setSaving(false);
    }
  };

  const toggleBan = async (member) => {
    const { error } = await portalService.updateStaff(member.id, { is_banned: !member.is_banned });
    if (error) return toast.error(error.message);
    toast.success(member.is_banned ? 'Account reactivated' : 'Account deactivated');
    fetchStaff();
  };

  const filteredStaff = React.useMemo(() => {
    return staff.filter((member) => {
      const matchesRole = !roleFilter || member.role === roleFilter;
      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        member.name?.toLowerCase().includes(q) ||
        member.email?.toLowerCase().includes(q) ||
        member.employee_code?.toLowerCase().includes(q);
      return matchesRole && matchesSearch;
    });
  }, [staff, searchQuery, roleFilter]);

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-[1600px] mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-950">Staff Management</h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5">
              Team members and role-based access control
            </p>
          </div>
          <button type="button" onClick={openCreate} className="btn btn-primary">
            <Plus className="w-4 h-4" />
            Add Staff
          </button>
        </div>

        {/* Filter Bar */}
        <div className="card">
          <div className="card-body">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search staff by name, email, or code..."
                  className="form-input pl-10 pr-9"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-zinc-700"
                    aria-label="Clear staff search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="form-select !w-auto min-w-[180px]"
                aria-label="Filter staff by role"
              >
                <option value="">All Roles</option>
                {Object.entries(ROLE_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            {loading ? (
              <div className="text-center py-12">
                <div className="spinner w-10 h-10 mx-auto mb-3"></div>
                <p className="text-sm text-gray-500">Loading staff...</p>
              </div>
            ) : filteredStaff.length === 0 ? (
              <div className="text-center py-12 text-sm text-gray-500">
                No staff members match the current filter.
              </div>
            ) : (
              <div className="table-container">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Warehouse</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStaff.map((member) => (
                      <tr key={member.id}>
                        <td>
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-zinc-900 text-white flex items-center justify-center text-xs font-semibold flex-shrink-0">
                              {member.name?.charAt(0).toUpperCase()}
                            </div>
                            <div>
                              <p className="font-medium text-zinc-900">{member.name}</p>
                              {member.employee_code && (
                                <p className="text-xs text-gray-400">{member.employee_code}</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="text-sm">{member.email}</td>
                        <td>
                          <span className="badge badge-primary">
                            <Shield className="w-3 h-3 mr-1" />
                            {ROLE_LABELS[member.role] || member.role}
                          </span>
                        </td>
                        <td className="text-sm">{member.warehouse_name || '—'}</td>
                        <td>
                          <span className={`badge ${member.is_banned ? 'badge-danger' : 'badge-success'}`}>
                            {member.is_banned ? 'Deactivated' : 'Active'}
                          </span>
                        </td>
                        <td>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => openEdit(member)}
                              className="btn btn-secondary btn-sm"
                              aria-label={`Edit ${member.name}`}
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => toggleBan(member)}
                              className={`btn btn-sm ${member.is_banned ? 'btn-success' : 'btn-danger'}`}
                            >
                              {member.is_banned ? 'Activate' : 'Deactivate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Create/Edit Modal */}
        {showForm && (
          <div className="modal">
            <div className="modal-backdrop" onClick={() => setShowForm(false)} />
            <div className="modal-content m-4">
              <div className="card-header flex items-center justify-between">
                <h3 className="font-semibold text-sm">
                  {editing ? `Edit: ${editing.name}` : 'Add Staff Member'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="p-1.5 rounded-lg text-gray-400 hover:text-zinc-800 hover:bg-gray-100"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSubmit} className="card-body">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="form-group">
                    <label className="form-label">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Email {editing ? '' : '*'}</label>
                    <input
                      type="email"
                      required={!editing}
                      disabled={!!editing}
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">
                      Password {editing ? '(leave blank to keep)' : '* (min 8 chars)'}
                    </label>
                    <input
                      type="password"
                      required={!editing}
                      minLength={editing ? 0 : 8}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Role *</label>
                    <select
                      required
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value })}
                      className="form-select"
                    >
                      {Object.entries(ROLE_LABELS)
                        .filter(([r]) => r !== 'super_admin')
                        .map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Phone</label>
                    <input
                      type="text"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Warehouse</label>
                    <select
                      value={form.warehouse_id}
                      onChange={(e) => setForm({ ...form, warehouse_id: e.target.value })}
                      className="form-select"
                    >
                      <option value="">None</option>
                      {warehouses.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group md:col-span-2">
                    <label className="form-label">Department</label>
                    <input
                      type="text"
                      value={form.department}
                      onChange={(e) => setForm({ ...form, department: e.target.value })}
                      className="form-input"
                      placeholder="e.g. Fulfillment"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-3 mt-4 pt-4 border-t border-gray-100">
                  <button type="button" onClick={() => setShowForm(false)} className="btn btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" disabled={saving} className="btn btn-primary">
                    {saving ? 'Saving...' : editing ? 'Update Staff' : 'Create Staff'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default StaffPage;
