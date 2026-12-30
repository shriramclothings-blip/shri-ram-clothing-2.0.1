import React, { useCallback, useEffect, useState } from 'react';
import {
  Mail, MessageCircle, Send, Bell, RefreshCw, Search, RotateCcw,
  CheckCircle2, AlertTriangle, XCircle, Paperclip, CalendarClock,
  CreditCard, Users, ShieldCheck, Megaphone, Sparkles,
} from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const SUB_TABS = [
  { key: 'logs',    label: 'Recent Email & WhatsApp Logs', icon: RefreshCw },
  { key: 'notices', label: 'Employee Notice Board',         icon: Megaphone },
  { key: 'direct',  label: 'Direct Message & ID Card Send', icon: Send },
];

const STATUS_BADGE = {
  sent:    'bg-emerald-100 text-emerald-800 border-emerald-200',
  failed:  'bg-rose-100 text-rose-800 border-rose-200',
  skipped: 'bg-amber-100 text-amber-800 border-amber-200',
  queued:  'bg-blue-100 text-blue-800 border-blue-200',
};

const PRIO_BADGE = {
  urgent:    'bg-rose-100 text-rose-800 border-rose-200',
  important: 'bg-amber-100 text-amber-800 border-amber-200',
  normal:    'bg-slate-100 text-slate-700 border-slate-200',
};

export default function AdminEmployeeCommunications({ employees: propEmployees = [] }) {
  const [subTab, setSubTab] = useState('logs');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [stats, setStats] = useState({});
  const [waStatus, setWaStatus] = useState({ connected: false, phoneNumber: null });
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [logs, setLogs] = useState([]);
  const [notices, setNotices] = useState([]);
  const [employees, setEmployees] = useState(propEmployees);

  // Filters
  const [channelFilter, setChannelFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [eventFilter, setEventFilter] = useState('');
  const [search, setSearch] = useState('');

  // Notice Composer State
  const [noticeForm, setNoticeForm] = useState({
    title: '',
    category: 'announcement',
    priority: 'normal',
    body: '',
    target_scope: 'all',
    target_value: '',
    target_employee_ids: [],
    send_email: true,
    send_whatsapp: true,
  });

  // Direct Message & ID Card Sender State
  const [directForm, setDirectForm] = useState({
    employee_ids: [],
    subject: '',
    message: '',
    send_email: true,
    send_whatsapp: true,
    attach_id_card: true,
  });
  const [quickCardEmpId, setQuickCardEmpId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (channelFilter) qs.set('channel', channelFilter);
      if (statusFilter) qs.set('status', statusFilter);
      if (eventFilter) qs.set('event_type', eventFilter);
      if (search.trim()) qs.set('search', search.trim());

      const [dashRes, empRes] = await Promise.all([
        api.get(`/v1/employees/communications/dashboard?${qs.toString()}`),
        propEmployees.length ? Promise.resolve(null) : api.get('/v1/employees?limit=200').catch(() => null),
      ]);
      const d = dashRes.data || {};
      setStats(d.stats || {});
      setWaStatus(d.whatsapp_status || { connected: false });
      setEmailConfigured(Boolean(d.email_configured));
      setLogs(d.logs || []);
      setNotices(d.notices || []);
      if (empRes?.data?.employees) setEmployees(empRes.data.employees);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load communication logs');
    } finally {
      setLoading(false);
    }
  }, [channelFilter, statusFilter, eventFilter, search, propEmployees.length]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (propEmployees.length) setEmployees(propEmployees);
  }, [propEmployees]);

  const handlePublishNotice = async (e) => {
    e.preventDefault();
    if (!noticeForm.title.trim() || !noticeForm.body.trim()) {
      return toast.error('Enter notice title and body message');
    }
    setBusy(true);
    try {
      const res = await api.post('/v1/employees/communications/notices', noticeForm);
      const d = res.data || {};
      toast.success(`Notice published! Email: ${d.email_sent_count || 0}, WhatsApp: ${d.wa_sent_count || 0} (${d.total_recipients || 0} staff)`);
      setNoticeForm({
        title: '', category: 'announcement', priority: 'normal', body: '',
        target_scope: 'all', target_value: '', target_employee_ids: [],
        send_email: true, send_whatsapp: true,
      });
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Notice broadcast failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSendDirect = async (e) => {
    e.preventDefault();
    if (!directForm.employee_ids.length) return toast.error('Select at least one employee');
    if (!directForm.subject.trim() || !directForm.message.trim()) return toast.error('Subject and message are required');
    setBusy(true);
    try {
      const res = await api.post('/v1/employees/communications/direct', directForm);
      toast.success(`Dispatched to ${res.data?.sent_to || directForm.employee_ids.length} employee(s)!`);
      setDirectForm((f) => ({ ...f, subject: '', message: '' }));
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to dispatch message');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickSendIdCard = async () => {
    if (!quickCardEmpId) return toast.error('Select an employee first');
    setBusy(true);
    try {
      const res = await api.post('/v1/employees/communications/send-id-card', {
        employee_id: Number(quickCardEmpId),
        attach_pdf: true,
        reason: 'Official ID Card delivered via Admin Communication Center',
      });
      const del = res.data?.delivery || {};
      toast.success(`ID Card sent — Email: ${del.email?.sent ? 'Sent' : (del.email?.reason || 'Skipped')}, WhatsApp: ${del.whatsapp?.sent ? 'Sent' : (del.whatsapp?.reason || 'Skipped')}`);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to send ID card');
    } finally {
      setBusy(false);
    }
  };

  const handleExpiryScan = async () => {
    setBusy(true);
    try {
      const res = await api.post('/v1/employees/communications/expiry-reminders', { within_days: 30 });
      toast.success(`Scanned expiring ID cards: notified ${res.data?.scanned || 0} employee(s).`);
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Expiry reminder scan failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRetry = async (logId) => {
    setBusy(true);
    try {
      await api.post(`/v1/employees/communications/retry/${logId}`);
      toast.success('Retry dispatched!');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Retry failed');
    } finally {
      setBusy(false);
    }
  };

  const departments = [...new Set(employees.map((e) => e.department).filter(Boolean))];
  const branches = [...new Set(employees.map((e) => e.branch_name).filter(Boolean))];

  return (
    <div className="space-y-5">
      {/* Live Channel Connectivity & Expiry Action Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold ${
            emailConfigured ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}>
            <Mail className="w-3.5 h-3.5" />
            <span>Email Service (Resend): {emailConfigured ? 'Ready' : 'Key Missing'}</span>
          </div>
          <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold ${
            waStatus.connected ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}>
            <MessageCircle className="w-3.5 h-3.5" />
            <span>WhatsApp Server: {waStatus.connected ? `Connected (${waStatus.phoneNumber || waStatus.instanceName})` : 'Offline (Connect in WhatsApp Manager)'}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={handleExpiryScan}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold"
          >
            <CalendarClock className="w-3.5 h-3.5" /> Send 30-Day Expiry Reminders ({stats.expiring_cards_count || 0})
          </button>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#112239] text-white text-xs font-bold hover:bg-[#1d3557]"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#E6D5BE] ${loading ? 'animate-spin' : ''}`} /> Refresh Logs
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          ['Emails Sent',       stats.emails_sent || 0,          'bg-[#112239] text-white', Mail],
          ['WhatsApp Sent',     stats.wa_sent || 0,              'bg-emerald-700 text-white', MessageCircle],
          ['Notices Published', stats.notices_count || 0,        'bg-slate-900 text-white', Megaphone],
          ['Expiring (30d)',    stats.expiring_cards_count || 0, 'bg-amber-600 text-white', CalendarClock],
          ['Skipped / Offline', stats.skipped_count || 0,        'bg-slate-600 text-white', AlertTriangle],
          ['Failed Deliveries', stats.failed_count || 0,         'bg-rose-700 text-white', XCircle],
        ].map(([label, val, cls, Icon]) => (
          <div key={label} className={`rounded-2xl p-4 shadow-sm ${cls}`}>
            <div className="flex items-center justify-between opacity-85">
              <span className="text-[11px] font-semibold">{label}</span>
              <Icon className="w-4 h-4" />
            </div>
            <div className="text-2xl font-extrabold mt-2">{val}</div>
          </div>
        ))}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-slate-200 shadow-sm">
        {SUB_TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setSubTab(key)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition ${
              subTab === key ? 'bg-[#112239] text-white shadow' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Icon className={`w-4 h-4 ${subTab === key ? 'text-[#E6D5BE]' : 'text-slate-400'}`} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* SUBTAB 1: RECENT LOGS & RETRY */}
      {subTab === 'logs' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2 flex-1">
              <div className="relative min-w-[200px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search staff, email, phone, subject…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs outline-none"
                />
              </div>
              <select value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white">
                <option value="">All Channels</option>
                <option value="email">Email Only</option>
                <option value="whatsapp">WhatsApp Only</option>
              </select>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white">
                <option value="">All Statuses</option>
                <option value="sent">Sent</option>
                <option value="failed">Failed</option>
                <option value="skipped">Skipped / Offline</option>
              </select>
              <select value={eventFilter} onChange={(e) => setEventFilter(e.target.value)} className="px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white">
                <option value="">All Events</option>
                <option value="employee_onboarded">Onboarded / Welcome</option>
                <option value="profile_updated">Profile Updated</option>
                <option value="photo_updated">Photo Updated</option>
                <option value="id_card_issued">ID Card Issued</option>
                <option value="id_card_reissued">ID Card Reissued</option>
                <option value="id_card_renewed">ID Card Renewed</option>
                <option value="id_card_status_changed">ID Card Status Changed</option>
                <option value="id_card_resend">ID Card Resend</option>
                <option value="id_card_expiry_reminder">Expiry Reminder</option>
                <option value="privilege_updated">Privilege Updated</option>
                <option value="privilege_used">Privilege Receipt</option>
                <option value="notice_broadcast">Official Notice</option>
                <option value="direct_message">Direct Message</option>
              </select>
            </div>
            <span className="text-xs text-slate-500">{logs.length} recent records</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 uppercase text-[10.5px]">
                  <th className="p-3">Employee</th>
                  <th className="p-3">Event Type</th>
                  <th className="p-3">Channel</th>
                  <th className="p-3">Subject &amp; Preview</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Timestamp</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{l.employee_name || 'Staff'}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{l.employee_code || l.recipient}</div>
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold uppercase text-[10px]">
                        {String(l.event_type || '').replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className={`inline-flex items-center gap-1 font-bold uppercase text-[11px] ${
                        l.channel === 'email' ? 'text-[#112239]' : 'text-emerald-700'
                      }`}>
                        {l.channel === 'email' ? <Mail className="w-3.5 h-3.5" /> : <MessageCircle className="w-3.5 h-3.5" />}
                        {l.channel}
                      </span>
                      <div className="text-[10.5px] text-slate-400 truncate max-w-[160px]">{l.recipient}</div>
                    </td>
                    <td className="p-3 max-w-sm">
                      <div className="font-semibold text-slate-800 truncate">{l.subject || '—'}</div>
                      <div className="text-[11px] text-slate-500 truncate">{l.message_preview}</div>
                      {l.has_attachment && (
                        <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                          <Paperclip className="w-2.5 h-2.5" /> {l.attachment_name || 'ID Card PDF'}
                        </span>
                      )}
                      {l.error_message && (
                        <div className="text-[10.5px] text-rose-600 mt-0.5">{l.error_message}</div>
                      )}
                    </td>
                    <td className="p-3">
                      <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase ${STATUS_BADGE[l.status] || STATUS_BADGE.queued}`}>
                        {l.status}
                      </span>
                    </td>
                    <td className="p-3 text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(l.created_at).toLocaleString('en-IN')}
                    </td>
                    <td className="p-3 text-right">
                      {(l.status === 'failed' || l.status === 'skipped') && l.employee_id && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRetry(l.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#112239] hover:bg-[#1d3557] text-white text-[11px] font-bold"
                        >
                          <RotateCcw className="w-3 h-3 text-[#E6D5BE]" /> Retry
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {!logs.length && (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-slate-400">
                      No employee communication records yet. Every profile update, ID card issue/reissue, privilege alert, or notice appears here automatically.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 2: EMPLOYEE NOTICE BOARD */}
      {subTab === 'notices' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form onSubmit={handlePublishNotice} className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm text-xs">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#112239]">
              <Megaphone className="w-4 h-4 text-[#C9A96E]" /> Broadcast Official Employee Notice
            </div>

            <div>
              <label className="font-semibold text-slate-600 block mb-1">Notice Title *</label>
              <input
                required
                value={noticeForm.title}
                onChange={(e) => setNoticeForm({ ...noticeForm, title: e.target.value })}
                placeholder="e.g. Revised Store Timings / Festive Holiday Policy"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Category</label>
                <select value={noticeForm.category} onChange={(e) => setNoticeForm({ ...noticeForm, category: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                  <option value="announcement">General Announcement</option>
                  <option value="policy">HR / Store Policy</option>
                  <option value="shift">Shift &amp; Schedule</option>
                  <option value="holiday">Holiday Circular</option>
                  <option value="id_compliance">ID Card Compliance</option>
                  <option value="privilege_update">Privilege Benefit Update</option>
                  <option value="urgent">Urgent Notice</option>
                </select>
              </div>
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Priority</label>
                <select value={noticeForm.priority} onChange={(e) => setNoticeForm({ ...noticeForm, priority: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                  <option value="normal">Normal</option>
                  <option value="important">Important</option>
                  <option value="urgent">Urgent (Bypass Routine Opt-Out)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-semibold text-slate-600 block mb-1">Target Audience</label>
                <select value={noticeForm.target_scope} onChange={(e) => setNoticeForm({ ...noticeForm, target_scope: e.target.value, target_value: '' })} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                  <option value="all">All Active Employees ({employees.length})</option>
                  <option value="department">Specific Department</option>
                  <option value="branch">Specific Branch</option>
                  <option value="role">Specific Role</option>
                </select>
              </div>
              {noticeForm.target_scope === 'department' && (
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Department</label>
                  <select value={noticeForm.target_value} onChange={(e) => setNoticeForm({ ...noticeForm, target_value: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                    <option value="">Select Dept…</option>
                    {departments.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
              )}
              {noticeForm.target_scope === 'branch' && (
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Branch</label>
                  <select value={noticeForm.target_value} onChange={(e) => setNoticeForm({ ...noticeForm, target_value: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                    <option value="">Select Branch…</option>
                    {branches.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
              )}
              {noticeForm.target_scope === 'role' && (
                <div>
                  <label className="font-semibold text-slate-600 block mb-1">Role</label>
                  <select value={noticeForm.target_value} onChange={(e) => setNoticeForm({ ...noticeForm, target_value: e.target.value })} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                    <option value="">Select Role…</option>
                    {['employee', 'cashier', 'store_manager', 'warehouse_manager', 'accountant', 'store_admin'].map((r) => (
                      <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <label className="font-semibold text-slate-600 block mb-1">Notice Details *</label>
              <textarea
                required
                rows={5}
                value={noticeForm.body}
                onChange={(e) => setNoticeForm({ ...noticeForm, body: e.target.value })}
                placeholder="Write clear instructions or policy updates for your staff…"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input type="checkbox" checked={noticeForm.send_email} onChange={(e) => setNoticeForm({ ...noticeForm, send_email: e.target.checked })} />
                <span>Send Official Email</span>
              </label>
              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input type="checkbox" checked={noticeForm.send_whatsapp} onChange={(e) => setNoticeForm({ ...noticeForm, send_whatsapp: e.target.checked })} />
                <span>Send WhatsApp Notice</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#112239] hover:bg-[#1d3557] text-white font-extrabold flex items-center justify-center gap-2"
            >
              <Megaphone className="w-4 h-4 text-[#E6D5BE]" /> {busy ? 'Broadcasting…' : 'Publish & Dispatch Notice'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-3 shadow-sm">
            <h3 className="text-sm font-bold text-[#112239]">Published Notice History ({notices.length})</h3>
            <div className="space-y-3 max-h-[600px] overflow-y-auto">
              {notices.map((n) => (
                <div key={n.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-bold text-[#112239]">{n.notice_ref}</span>
                        <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${PRIO_BADGE[n.priority] || PRIO_BADGE.normal}`}>
                          {n.priority}
                        </span>
                        <span className="text-[11px] text-slate-500 capitalize">Target: {n.target_scope}{n.target_value ? ` (${n.target_value})` : ''}</span>
                      </div>
                      <h4 className="font-bold text-slate-900 text-sm mt-1">{n.title}</h4>
                    </div>
                    <span className="text-[11px] text-slate-400 whitespace-nowrap">{new Date(n.created_at).toLocaleString('en-IN')}</span>
                  </div>
                  <p className="text-xs text-slate-600 whitespace-pre-wrap">{n.body}</p>
                  <div className="flex flex-wrap gap-3 pt-2 border-t border-slate-200/70 text-[11px] font-semibold">
                    <span className="text-[#112239]">Emails Sent: {n.email_sent_count}</span>
                    <span className="text-emerald-700">WhatsApp Sent: {n.wa_sent_count}</span>
                    <span className="text-indigo-700">Acknowledged: {n.acknowledged_count || 0}</span>
                    <span className="text-slate-400 ml-auto">By {n.created_by_name}</span>
                  </div>
                </div>
              ))}
              {!notices.length && <div className="text-xs text-slate-400 py-10 text-center">No staff notices published yet.</div>}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 3: DIRECT MESSAGE & ID CARD RESEND */}
      {subTab === 'direct' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Quick 1-Click Send Active ID Card PDF */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#C9A96E]/40 p-5 space-y-4 shadow-sm text-xs">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#112239]">
              <CreditCard className="w-4 h-4 text-[#C9A96E]" /> Instant ID Card PDF Delivery
            </div>
            <p className="text-slate-500 leading-relaxed">
              Deliver an employee&apos;s official CR80 ID Card PDF + QR Verification Link simultaneously to their verified <strong>Email</strong> and <strong>WhatsApp</strong>.
            </p>
            <div>
              <label className="font-semibold text-slate-600 block mb-1">Select Employee</label>
              <select value={quickCardEmpId} onChange={(e) => setQuickCardEmpId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                <option value="">Choose Employee…</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.full_name || e.name} ({e.employee_code || `EMP-${e.id}`}) — {e.active_card_number || 'Check Card'}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={busy || !quickCardEmpId}
              onClick={handleQuickSendIdCard}
              className="w-full py-2.5 rounded-xl bg-[#C9A96E] hover:bg-[#E6D5BE] text-[#112239] font-extrabold flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Send className="w-4 h-4" /> Send ID Card PDF (Email &amp; WhatsApp)
            </button>
          </div>

          {/* Custom Direct Staff Email + WhatsApp */}
          <form onSubmit={handleSendDirect} className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-sm text-xs">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[#112239]">
              <Mail className="w-4 h-4 text-[#C9A96E]" /> Send Direct Staff Email &amp; WhatsApp
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-semibold text-slate-600">Select Recipients ({directForm.employee_ids.length} selected)</label>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setDirectForm((f) => ({ ...f, employee_ids: employees.map((x) => x.id) }))} className="text-[#112239] font-bold hover:underline">Select All</button>
                  <button type="button" onClick={() => setDirectForm((f) => ({ ...f, employee_ids: [] }))} className="text-rose-600 font-bold hover:underline">Clear</button>
                </div>
              </div>
              <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5 bg-slate-50">
                {employees.map((e) => {
                  const checked = directForm.employee_ids.includes(e.id);
                  return (
                    <label key={e.id} className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(ev) => setDirectForm((f) => ({
                          ...f,
                          employee_ids: ev.target.checked ? [...f.employee_ids, e.id] : f.employee_ids.filter((id) => id !== e.id),
                        }))}
                      />
                      <span className="truncate font-semibold">{e.full_name || e.name}</span>
                      <span className="text-[10px] text-slate-400 font-mono ml-auto">{e.employee_code || ''}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-600 block mb-1">Subject *</label>
              <input
                required
                value={directForm.subject}
                onChange={(e) => setDirectForm({ ...directForm, subject: e.target.value })}
                placeholder="e.g. Store Audit Tomorrow / Salary Slip Notice"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-600 block mb-1">Message *</label>
              <textarea
                required
                rows={4}
                value={directForm.message}
                onChange={(e) => setDirectForm({ ...directForm, message: e.target.value })}
                placeholder="Write direct communication for selected employees…"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input type="checkbox" checked={directForm.send_email} onChange={(e) => setDirectForm({ ...directForm, send_email: e.target.checked })} />
                <span>Send Email</span>
              </label>
              <label className="flex items-center gap-2 font-semibold cursor-pointer">
                <input type="checkbox" checked={directForm.send_whatsapp} onChange={(e) => setDirectForm({ ...directForm, send_whatsapp: e.target.checked })} />
                <span>Send WhatsApp</span>
              </label>
              <label className="flex items-center gap-2 font-semibold cursor-pointer text-[#8c6d46]">
                <input type="checkbox" checked={directForm.attach_id_card} onChange={(e) => setDirectForm({ ...directForm, attach_id_card: e.target.checked })} />
                <span>Attach Each Employee&apos;s Active ID Card PDF</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#112239] hover:bg-[#1d3557] text-white font-extrabold flex items-center justify-center gap-2"
            >
              <Send className="w-4 h-4 text-[#E6D5BE]" /> {busy ? 'Sending…' : 'Send Direct Communication'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
