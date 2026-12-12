import React, { useState, useEffect } from 'react';
import DashboardLayout from '../components/layout/DashboardLayout';
import { useAuth } from '../contexts/AuthContext';
import { apiService } from '../services/api.service';
import toast from 'react-hot-toast';
import { Settings as SettingsIcon, User, Building, Save } from 'lucide-react';

const SettingsPage = () => {
  const { user, updateUser } = useAuth();
  const [tab, setTab] = useState('profile');
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
  });

  useEffect(() => {
    setProfile({
      name: user?.name || '',
      phone: user?.phone || '',
    });
  }, [user]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const { error } = await apiService.put('/api/users/profile', profile);
      if (error) {
        toast.error(error.message || 'Failed to save profile');
        return;
      }
      updateUser({ ...user, ...profile });
      toast.success('Profile updated');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 lg:p-7 max-w-4xl mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-zinc-950">Settings</h1>
            <p className="text-gray-500 text-xs sm:text-sm mt-0.5">
              Account profile and Shri Ram Clothings backend configuration
            </p>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('profile')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium transition-all ${
                tab === 'profile'
                  ? 'bg-zinc-900 text-white shadow-sm'
                  : 'bg-white text-zinc-700 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              <User className="w-3.5 h-3.5" /> Profile
            </button>
            <button
              type="button"
              onClick={() => setTab('system')}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium transition-all ${
                tab === 'system'
                  ? 'bg-zinc-900 text-white shadow-sm'
                  : 'bg-white text-zinc-700 border border-gray-200 hover:bg-gray-50'
              }`}
            >
              <Building className="w-3.5 h-3.5" /> System
            </button>
          </div>
        </div>

        {tab === 'profile' && (
          <div className="card">
            <div className="card-header">
              <h3 className="font-semibold text-sm">Your Profile</h3>
            </div>
            <form onSubmit={handleSaveProfile} className="card-body">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="form-group">
                  <label className="form-label">Full Name</label>
                  <input
                    type="text"
                    value={profile.name}
                    onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                    className="form-input"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Phone</label>
                  <input
                    type="text"
                    value={profile.phone}
                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                    className="form-input"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Email (read-only)</label>
                  <input
                    type="email"
                    value={user?.email || ''}
                    disabled
                    className="form-input"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Role</label>
                  <input
                    type="text"
                    value={(user?.role || '').replace(/_/g, ' ')}
                    disabled
                    className="form-input capitalize"
                  />
                </div>
              </div>
              <div className="flex justify-end pt-4 border-t border-gray-100 mt-2">
                <button type="submit" disabled={saving} className="btn btn-primary">
                  <Save className="w-4 h-4" />
                  {saving ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        )}

        {tab === 'system' && (
          <div className="space-y-4">
            <div className="card">
              <div className="card-header">
                <h3 className="font-semibold text-sm flex items-center gap-2">
                  <SettingsIcon className="w-4 h-4 text-zinc-700" /> System Configuration
                </h3>
              </div>
              <div className="card-body space-y-3 text-sm">
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Authentication</span>
                  <span className="badge badge-success">Shared with Shri Ram Clothings main website</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Database</span>
                  <span className="badge badge-success">Existing Shri Ram Clothings PostgreSQL</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Courier Booking</span>
                  <span className="badge badge-primary">Manual + Delhivery API</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Staff &amp; Roles</span>
                  <span className="badge badge-primary">Managed via Staff module</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Courier Partners</span>
                  <span className="badge badge-primary">Managed via Courier module</span>
                </div>
              </div>
            </div>
            <div className="alert alert-info">
              <p className="text-xs sm:text-sm">
                Business settings (courier credentials, automation rules, notification templates)
                are configured on the existing Shri Ram Clothings backend and managed by administrators through
                the Courier Partners, Returns, and Staff modules in this portal. API credentials are
                stored securely on the server and never exposed to the browser.
              </p>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
};

export default SettingsPage;
