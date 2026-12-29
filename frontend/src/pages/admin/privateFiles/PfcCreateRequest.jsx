import { useState, useEffect } from 'react';
import { Plus, Trash2, BookmarkPlus, Link2, Lock, FileText, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../utils/api';
import { EXTENSION_GROUPS, ALL_EXTENSIONS, mono } from './pfcHelpers';

const EMPTY_REQ = () => ({ label: '', description: '', is_required: true });

export default function PfcCreateRequest({ onCreated, onCancel }) {
  const [templates, setTemplates] = useState([]);
  const [saving, setSaving] = useState(false);
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');

  const [form, setForm] = useState({
    customer_name: '',
    customer_mobile: '',
    customer_email: '',
    customer_ref_id: '',
    order_ref_id: '',
    title: '',
    instructions: '',
    internal_notes: '',
    max_files: 10,
    max_file_size_mb: 25,
    expiry_mode: 'preset',
    expires_in_hours: 72,
    expires_at: '',
    password: '',
    send_email: true,
    allowed_extensions: [...ALL_EXTENSIONS],
  });

  const [requirements, setRequirements] = useState([EMPTY_REQ()]);

  useEffect(() => {
    Promise.all([
      api.get('/admin/private-files/templates').catch(() => ({ data: { items: [] } })),
      api.get('/admin/private-files/settings').catch(() => ({ data: null })),
    ]).then(([tplRes, setRes]) => {
      setTemplates(tplRes.data?.items || []);
      const s = setRes.data?.settings;
      if (s) {
        setForm((prev) => ({
          ...prev,
          max_files: Number(s.default_max_files || 10),
          max_file_size_mb: Number(s.default_max_file_size_mb || 25),
          expires_in_hours: Number(s.default_expiry_hours || 72),
          send_email: s.auto_email_on_create !== false,
          allowed_extensions: Array.isArray(s.allowed_extensions) && s.allowed_extensions.length
            ? s.allowed_extensions
            : [...ALL_EXTENSIONS],
        }));
      }
    });
  }, []);

  const applyTemplate = (tpl) => {
    setSelectedTemplateId(tpl.id);
    setForm((prev) => ({
      ...prev,
      title: tpl.title || prev.title,
      instructions: tpl.instructions || '',
      max_files: Number(tpl.max_files || prev.max_files),
      max_file_size_mb: Number(tpl.max_file_size_mb || prev.max_file_size_mb),
      expires_in_hours: Number(tpl.default_expiry_hours || prev.expires_in_hours),
      expiry_mode: 'preset',
      allowed_extensions: Array.isArray(tpl.allowed_extensions) && tpl.allowed_extensions.length
        ? tpl.allowed_extensions
        : prev.allowed_extensions,
    }));
    const reqs = Array.isArray(tpl.requirements) && tpl.requirements.length
      ? tpl.requirements.map((r) => ({
          label: r.label || '',
          description: r.description || '',
          is_required: r.is_required !== false,
        }))
      : [EMPTY_REQ()];
    setRequirements(reqs);
    toast.success(`Template "${tpl.name}" loaded`);
  };

  const toggleExtension = (ext) => {
    setForm((prev) => {
      const has = prev.allowed_extensions.includes(ext);
      const next = has
        ? prev.allowed_extensions.filter((x) => x !== ext)
        : [...prev.allowed_extensions, ext];
      return { ...prev, allowed_extensions: next };
    });
  };

  const toggleGroup = (exts) => {
    setForm((prev) => {
      const allSelected = exts.every((e) => prev.allowed_extensions.includes(e));
      const next = allSelected
        ? prev.allowed_extensions.filter((e) => !exts.includes(e))
        : [...new Set([...prev.allowed_extensions, ...exts])];
      return { ...prev, allowed_extensions: next };
    });
  };

  const handleSaveTemplate = async () => {
    if (!templateName.trim() || !form.title.trim()) {
      toast.error('Enter template name and request title first.');
      return;
    }
    try {
      const res = await api.post('/admin/private-files/templates', {
        name: templateName.trim(),
        title: form.title.trim(),
        instructions: form.instructions.trim(),
        requirements: requirements.filter((r) => r.label.trim()),
        max_files: Number(form.max_files),
        max_file_size_mb: Number(form.max_file_size_mb),
        default_expiry_hours: Number(form.expires_in_hours || 72),
        allowed_extensions: form.allowed_extensions,
      });
      setTemplates((prev) => [...prev, res.data.template]);
      setTemplateName('');
      setShowSaveTemplate(false);
      toast.success('Template saved');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save template');
    }
  };

  const handleDeleteTemplate = async (e, id) => {
    e.stopPropagation();
    if (!window.confirm('Delete this custom template?')) return;
    try {
      await api.delete(`/admin/private-files/templates/${id}`);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      toast.success('Template deleted');
    } catch {
      toast.error('Failed to delete template');
    }
  };

  const submit = async (saveAsDraft = false) => {
    if (!form.customer_name.trim()) return toast.error('Customer name is required.');
    if (!form.customer_mobile.trim()) return toast.error('Customer mobile number is required.');
    if (!form.title.trim()) return toast.error('Request title is required.');
    if (form.allowed_extensions.length === 0) return toast.error('Select at least one allowed file format.');
    if (form.expiry_mode === 'custom' && !form.expires_at) return toast.error('Select an expiration date & time.');

    setSaving(true);
    try {
      const payload = {
        customer_name: form.customer_name.trim(),
        customer_mobile: form.customer_mobile.trim(),
        customer_email: form.customer_email.trim() || null,
        customer_ref_id: form.customer_ref_id.trim() || null,
        order_ref_id: form.order_ref_id.trim() || null,
        title: form.title.trim(),
        instructions: form.instructions.trim(),
        internal_notes: form.internal_notes.trim(),
        requirements: requirements.filter((r) => r.label.trim()),
        max_files: Number(form.max_files),
        max_file_size_mb: Number(form.max_file_size_mb),
        allowed_extensions: form.allowed_extensions,
        expires_in_hours: form.expiry_mode === 'preset' ? Number(form.expires_in_hours) : null,
        expires_at: form.expiry_mode === 'custom' ? new Date(form.expires_at).toISOString() : null,
        password: form.password.trim() || '',
        send_email: !saveAsDraft && Boolean(form.send_email),
        save_as_draft: saveAsDraft,
        template_id: selectedTemplateId || null,
      };
      const res = await api.post('/admin/private-files/requests', payload);
      const delivery = res.data?.delivery;
      if (saveAsDraft) {
        toast.success('Draft request saved');
      } else if (delivery?.email_sent && delivery?.notification_sent) {
        toast.success(`Link generated, emailed to ${delivery.email_recipient} & customer notified`);
      } else if (delivery?.email_sent) {
        toast.success(`Link generated & emailed to ${delivery.email_recipient}`);
      } else if (delivery?.notification_sent) {
        toast.success('Link generated & customer notified (in-app/push)');
      } else if (form.send_email && form.customer_email.trim() && delivery?.email_note) {
        toast.success(`Link generated (email note: ${delivery.email_note})`);
      } else {
        toast.success('Private collection link generated');
      }
      onCreated(res.data.request);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create request');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 1080 }}>
      {/* Template Bar */}
      <div style={{ ...mono.card, padding: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#0a0a0a', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
              Request Templates
            </div>
            <div style={{ fontSize: 12, color: '#71717a', marginTop: 2 }}>
              Load a preconfigured document checklist or configure custom requirements below.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowSaveTemplate((v) => !v)}
            style={mono.btnSecondary}
          >
            <BookmarkPlus size={14} /> Save Current as Template
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {templates.map((tpl) => {
            const active = selectedTemplateId === tpl.id;
            return (
              <div
                key={tpl.id}
                onClick={() => applyTemplate(tpl)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 11px',
                  borderRadius: 4,
                  fontSize: 12,
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                  background: active ? '#0a0a0a' : '#fafafa',
                  color: active ? '#ffffff' : '#18181b',
                  border: active ? '1px solid #0a0a0a' : '1px solid #d4d4d8',
                }}
              >
                <FileText size={12} />
                <span>{tpl.name}</span>
                {!tpl.is_system && (
                  <button
                    type="button"
                    onClick={(e) => handleDeleteTemplate(e, tpl.id)}
                    style={{ background: 'none', border: 'none', color: active ? '#d4d4d8' : '#71717a', cursor: 'pointer', padding: 0, display: 'flex' }}
                    title="Delete template"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {showSaveTemplate && (
          <div style={{ display: 'flex', gap: 8, marginTop: 12, paddingTop: 12, borderTop: '1px solid #e4e4e7' }}>
            <input
              value={templateName}
              onChange={(e) => setTemplateName(e.target.value)}
              placeholder="Template name (e.g. Custom GST Proof)"
              style={{ ...mono.input, maxWidth: 320 }}
            />
            <button type="button" onClick={handleSaveTemplate} style={mono.btnPrimary}>Save Template</button>
            <button type="button" onClick={() => setShowSaveTemplate(false)} style={mono.btnSecondary}>Cancel</button>
          </div>
        )}
      </div>

      {/* Customer Details */}
      <div style={{ ...mono.card, padding: 18 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#0a0a0a', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: 14 }}>
          1. Customer Information
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
          <div>
            <label style={mono.label}>Customer Name *</label>
            <input
              value={form.customer_name}
              onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
              placeholder="Full name"
              style={mono.input}
            />
          </div>
          <div>
            <label style={mono.label}>Mobile Number *</label>
            <input
              value={form.customer_mobile}
              onChange={(e) => setForm({ ...form, customer_mobile: e.target.value })}
              placeholder="+91 98XXXXXXXX"
              style={mono.input}
            />
          </div>
          <div>
            <label style={mono.label}>Email (Optional)</label>
            <input
              type="email"
              value={form.customer_email}
              onChange={(e) => setForm({ ...form, customer_email: e.target.value })}
              placeholder="customer@email.com"
              style={mono.input}
            />
          </div>
          <div>
            <label style={mono.label}>Customer ID (Optional)</label>
            <input
              value={form.customer_ref_id}
              onChange={(e) => setForm({ ...form, customer_ref_id: e.target.value })}
              placeholder="e.g. CUST-1042"
              style={mono.input}
            />
          </div>
          <div>
            <label style={mono.label}>Related Order ID (Optional)</label>
            <input
              value={form.order_ref_id}
              onChange={(e) => setForm({ ...form, order_ref_id: e.target.value })}
              placeholder="e.g. SRC-2026-0091"
              style={mono.input}
            />
          </div>
        </div>
      </div>

      {/* Request Details */}
      <div style={{ ...mono.card, padding: 18 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#0a0a0a', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: 14 }}>
          2. Request Configuration
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={mono.label}>Request Title *</label>
            <input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Payment Verification / Product Exchange Verification"
              style={mono.input}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14 }}>
            <div>
              <label style={mono.label}>Instructions for Customer (Visible on Upload Page)</label>
              <textarea
                rows={3}
                value={form.instructions}
                onChange={(e) => setForm({ ...form, instructions: e.target.value })}
                placeholder="Explain clearly what documents to upload and any quality guidelines..."
                style={{ ...mono.input, resize: 'vertical' }}
              />
            </div>
            <div>
              <label style={mono.label}>Internal Admin Notes (Strictly Private)</label>
              <textarea
                rows={3}
                value={form.internal_notes}
                onChange={(e) => setForm({ ...form, internal_notes: e.target.value })}
                placeholder="Context for staff review — never shown to the customer."
                style={{ ...mono.input, resize: 'vertical', background: '#fafafa' }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Required Documents */}
      <div style={{ ...mono.card, padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#0a0a0a', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
            3. Required Documents ({requirements.filter((r) => r.label.trim()).length})
          </div>
          <button
            type="button"
            onClick={() => setRequirements((prev) => [...prev, EMPTY_REQ()])}
            style={mono.btnSecondary}
          >
            <Plus size={14} /> Add Requirement
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {requirements.map((reqItem, idx) => (
            <div
              key={idx}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(180px, 1.2fr) minmax(180px, 1.5fr) auto auto',
                gap: 10,
                alignItems: 'center',
                padding: 10,
                background: '#fafafa',
                border: '1px solid #e4e4e7',
                borderRadius: 4,
              }}
            >
              <input
                value={reqItem.label}
                onChange={(e) => {
                  const val = e.target.value;
                  setRequirements((prev) => prev.map((it, i) => (i === idx ? { ...it, label: val } : it)));
                }}
                placeholder="Document name (e.g. Payment screenshot)"
                style={mono.input}
              />
              <input
                value={reqItem.description}
                onChange={(e) => {
                  const val = e.target.value;
                  setRequirements((prev) => prev.map((it, i) => (i === idx ? { ...it, description: val } : it)));
                }}
                placeholder="Optional note / guidance"
                style={mono.input}
              />
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#3f3f46', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                <input
                  type="checkbox"
                  checked={reqItem.is_required}
                  onChange={(e) => {
                    const chk = e.target.checked;
                    setRequirements((prev) => prev.map((it, i) => (i === idx ? { ...it, is_required: chk } : it)));
                  }}
                />
                Required
              </label>
              <button
                type="button"
                onClick={() => setRequirements((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : [EMPTY_REQ()]))}
                style={mono.btnGhost}
                title="Remove requirement"
              >
                <Trash2 size={14} color="#71717a" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Limits, Expiration, Security */}
      <div style={{ ...mono.card, padding: 18 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#0a0a0a', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: 14 }}>
          4. Upload Limits, Expiration & Security
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 16 }}>
          <div>
            <label style={mono.label}>Max Uploads</label>
            <input
              type="number"
              min={1}
              max={200}
              value={form.max_files}
              onChange={(e) => setForm({ ...form, max_files: e.target.value })}
              style={mono.input}
            />
          </div>
          <div>
            <label style={mono.label}>Max File Size (MB)</label>
            <input
              type="number"
              min={0.5}
              max={500}
              step={0.5}
              value={form.max_file_size_mb}
              onChange={(e) => setForm({ ...form, max_file_size_mb: e.target.value })}
              style={mono.input}
            />
          </div>
          <div>
            <label style={mono.label}>Link Expiration</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <select
                value={form.expiry_mode === 'custom' ? 'custom' : String(form.expires_in_hours)}
                onChange={(e) => {
                  if (e.target.value === 'custom') {
                    setForm({ ...form, expiry_mode: 'custom' });
                  } else {
                    setForm({ ...form, expiry_mode: 'preset', expires_in_hours: Number(e.target.value) });
                  }
                }}
                style={mono.input}
              >
                <option value="6">6 hours</option>
                <option value="24">24 hours</option>
                <option value="48">48 hours</option>
                <option value="72">72 hours (3 days)</option>
                <option value="168">7 days</option>
                <option value="336">14 days</option>
                <option value="720">30 days</option>
                <option value="custom">Custom date & time…</option>
              </select>
            </div>
            {form.expiry_mode === 'custom' && (
              <input
                type="datetime-local"
                value={form.expires_at}
                onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
                style={{ ...mono.input, marginTop: 8 }}
              />
            )}
          </div>
          <div>
            <label style={mono.label}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <Lock size={11} /> Optional Password
              </span>
            </label>
            <input
              type="text"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Leave empty for no password"
              style={mono.input}
            />
          </div>
        </div>

        {/* Allowed extensions */}
        <div>
          <label style={mono.label}>Permitted File Formats</label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            {EXTENSION_GROUPS.map((grp) => {
              const allOn = grp.exts.every((e) => form.allowed_extensions.includes(e));
              return (
                <div key={grp.group} style={{ background: '#fafafa', border: '1px solid #e4e4e7', borderRadius: 4, padding: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#18181b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{grp.group}</span>
                    <button
                      type="button"
                      onClick={() => toggleGroup(grp.exts)}
                      style={{ background: 'none', border: 'none', fontSize: 11, color: '#52525b', cursor: 'pointer', textDecoration: 'underline' }}
                    >
                      {allOn ? 'Clear' : 'All'}
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {grp.exts.map((ext) => {
                      const on = form.allowed_extensions.includes(ext);
                      return (
                        <button
                          key={ext}
                          type="button"
                          onClick={() => toggleExtension(ext)}
                          style={{
                            padding: '3px 8px',
                            fontSize: 11,
                            fontWeight: 600,
                            borderRadius: 3,
                            textTransform: 'uppercase',
                            cursor: 'pointer',
                            background: on ? '#0a0a0a' : '#ffffff',
                            color: on ? '#ffffff' : '#71717a',
                            border: on ? '1px solid #0a0a0a' : '1px solid #d4d4d8',
                          }}
                        >
                          {ext}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Actions */}
      <div style={{ ...mono.cardMuted, padding: '12px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#0a0a0a', cursor: 'pointer', fontWeight: 500 }}>
          <input
            type="checkbox"
            checked={Boolean(form.send_email)}
            onChange={(e) => setForm({ ...form, send_email: e.target.checked })}
          />
          <span>
            Automatically email private link &amp; notify customer
            {form.customer_email.trim()
              ? <span style={{ color: '#52525b', fontWeight: 400 }}> ({form.customer_email.trim()})</span>
              : <span style={{ color: '#71717a', fontWeight: 400 }}> (will notify matching registered user if email is empty)</span>}
          </span>
        </label>
        <div style={{ display: 'flex', gap: 10 }}>
          {onCancel && (
            <button type="button" onClick={onCancel} style={mono.btnSecondary}>Cancel</button>
          )}
          <button
            type="button"
            disabled={saving}
            onClick={() => submit(true)}
            style={mono.btnSecondary}
          >
            Save as Draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => submit(false)}
            style={{ ...mono.btnPrimary, opacity: saving ? 0.65 : 1 }}
          >
            <Link2 size={14} /> {saving ? 'Creating…' : 'Create & Generate Private Link'}
          </button>
        </div>
      </div>
    </div>
  );
}
