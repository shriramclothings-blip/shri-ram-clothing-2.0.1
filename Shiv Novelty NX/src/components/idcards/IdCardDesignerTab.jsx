import React, { useEffect, useState } from 'react';
import { Save, Plus, Upload, Star, RotateCcw, Eye, Palette, Move, Trash2 } from 'lucide-react';
import api from '../../utils/api';
import toast from 'react-hot-toast';
import Cr80CardRenderer from './Cr80CardRenderer';

export default function IdCardDesignerTab({ templates = [], categories = [], employees = [], onReload }) {
  const [selectedId, setSelectedId] = useState(null);
  const [side, setSide] = useState('front');
  const [selectedElement, setSelectedElement] = useState('photo');
  const [sampleEmpId, setSampleEmpId] = useState('');
  const [saving, setSaving] = useState(false);

  const [tplName, setTplName] = useState('');
  const [orientation, setOrientation] = useState('portrait');
  const [categoryId, setCategoryId] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [logoUrl, setLogoUrl] = useState('/logo-dark.png');
  const [signatureUrl, setSignatureUrl] = useState('');
  const [frontBgUrl, setFrontBgUrl] = useState('');
  const [backBgUrl, setBackBgUrl] = useState('');
  const [design, setDesign] = useState({});

  const loadTemplate = (t) => {
    if (!t) return;
    setSelectedId(t.id);
    setTplName(t.name || 'Custom Template');
    setOrientation(t.orientation || 'portrait');
    setCategoryId(t.category_id || '');
    setIsDefault(Boolean(t.is_default));
    setLogoUrl(t.logo_url || '/logo-dark.png');
    setSignatureUrl(t.signature_url || '');
    setFrontBgUrl(t.front_background_url || '');
    setBackBgUrl(t.back_background_url || '');
    setDesign(JSON.parse(JSON.stringify(t.design_json || {})));
  };

  useEffect(() => {
    if (templates.length && !selectedId) {
      loadTemplate(templates.find((t) => t.is_default) || templates[0]);
    }
  }, [templates]);

  const activeTemplate = templates.find((t) => t.id === selectedId) || templates[0];
  const sampleEmployee = employees.find((e) => String(e.id) === String(sampleEmpId)) || employees[0] || {
    full_name: 'Mayur Patel',
    designation: 'Software Developer',
    department: 'IT & Software',
    branch_name: 'Main Branch',
    employee_code: 'EMP-00001',
  };

  const updateTheme = (key, val) => {
    setDesign((d) => ({ ...d, theme: { ...(d.theme || {}), [key]: val } }));
  };

  const updateFront = (key, val) => {
    setDesign((d) => ({ ...d, front: { ...(d.front || {}), [key]: val } }));
  };

  const updateBack = (key, val) => {
    setDesign((d) => ({ ...d, back: { ...(d.back || {}), [key]: val } }));
  };

  const updateTypography = (key, val) => {
    setDesign((d) => ({ ...d, typography: { ...(d.typography || {}), [key]: val } }));
  };

  const handleMoveElement = (targetSide, elKey, newCoords) => {
    setDesign((d) => {
      const sideObj = { ...(d[targetSide] || {}) };
      const elements = { ...(sideObj.elements || {}), [elKey]: newCoords };
      return { ...d, [targetSide]: { ...sideObj, elements } };
    });
  };

  const uploadImage = async (e, setter) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/v1/id-cards/upload-asset', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setter(res.data.url);
      toast.success('Asset uploaded');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Upload failed');
    }
  };

  const saveTemplate = async (asNew = false) => {
    if (!tplName.trim()) return toast.error('Enter template name');
    setSaving(true);
    try {
      const payload = {
        name: asNew ? `${tplName.trim()} (Copy)` : tplName.trim(),
        category_id: categoryId || null,
        orientation,
        width_mm: orientation === 'landscape' ? 85.60 : 53.98,
        height_mm: orientation === 'landscape' ? 53.98 : 85.60,
        is_default: isDefault,
        logo_url: logoUrl || '/logo-dark.png',
        signature_url: signatureUrl || null,
        front_background_url: frontBgUrl || null,
        back_background_url: backBgUrl || null,
        design_json: design,
      };
      if (asNew || !selectedId) {
        const res = await api.post('/v1/id-cards/templates', payload);
        toast.success('New ID template saved');
        await onReload?.();
        loadTemplate(res.data.template);
      } else {
        const res = await api.put(`/v1/id-cards/templates/${selectedId}`, payload);
        toast.success('Template changes saved');
        await onReload?.();
        loadTemplate(res.data.template);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save template');
    } finally {
      setSaving(false);
    }
  };

  const deleteCurrent = async () => {
    if (!selectedId || templates.length <= 1) return;
    if (!window.confirm(`Delete template "${tplName}"?`)) return;
    try {
      await api.delete(`/v1/id-cards/templates/${selectedId}`);
      toast.success('Template deleted');
      setSelectedId(null);
      await onReload?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Delete failed');
    }
  };

  const currentElements = (design[side]?.elements) || {};

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left Config Panel */}
      <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-5 shadow-sm">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-sm font-bold text-[#112239] flex items-center gap-2">
            <Palette className="w-4 h-4 text-[#C9A96E]" /> CR80 Drag-and-Drop Designer
          </div>
          <span className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-600">
            {orientation === 'landscape' ? '85.60 × 53.98 mm' : '53.98 × 85.60 mm'}
          </span>
        </div>

        {/* Template Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="font-semibold text-slate-600 block mb-1">Active Template</label>
            <select
              value={selectedId || ''}
              onChange={(e) => loadTemplate(templates.find((t) => String(t.id) === e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>{t.name}{t.is_default ? ' ★' : ''}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-semibold text-slate-600 block mb-1">Preview Employee</label>
            <select
              value={sampleEmpId}
              onChange={(e) => setSampleEmpId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
            >
              <option value="">Sample: Mayur Patel</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.full_name} ({e.employee_code})</option>
              ))}
            </select>
          </div>
        </div>

        {/* Name & Orientation */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="font-semibold text-slate-600 block mb-1">Template Name</label>
            <input
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300"
            />
          </div>
          <div>
            <label className="font-semibold text-slate-600 block mb-1">Orientation (ISO CR80)</label>
            <div className="grid grid-cols-2 gap-2">
              {['portrait', 'landscape'].map((o) => (
                <button
                  key={o}
                  type="button"
                  onClick={() => setOrientation(o)}
                  className={`py-2 rounded-lg font-semibold border capitalize ${
                    orientation === o ? 'bg-[#112239] text-white border-[#112239]' : 'bg-white text-slate-700 border-slate-300'
                  }`}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Theme Colors */}
        <div>
          <div className="text-xs font-bold text-slate-700 mb-2">Brand Palette & Typography</div>
          <div className="grid grid-cols-4 gap-2 text-[11px]">
            {[
              ['primary', 'Primary Navy'],
              ['cream', 'Cream Wave'],
              ['gold', 'Gold Trim'],
              ['surface', 'Card Surface'],
            ].map(([k, lbl]) => (
              <label key={k} className="flex flex-col items-center gap-1 p-2 rounded-lg border border-slate-200 cursor-pointer">
                <input
                  type="color"
                  value={design.theme?.[k] || '#112239'}
                  onChange={(e) => updateTheme(k, e.target.value)}
                  className="w-8 h-6 border-0 bg-transparent cursor-pointer"
                />
                <span className="text-slate-600 font-medium text-center">{lbl}</span>
              </label>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 mt-2.5 text-xs">
            <div>
              <label className="text-[11px] text-slate-500">Font Family</label>
              <select
                value={design.typography?.fontFamily || 'Helvetica'}
                onChange={(e) => updateTypography('fontFamily', e.target.value)}
                className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white"
              >
                <option value="Helvetica">Inter / Helvetica</option>
                <option value="Georgia">Classic Serif</option>
                <option value="Courier">Monospace Tech</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Name Size</label>
              <input
                type="number" min={9} max={20}
                value={design.typography?.nameSize || 13}
                onChange={(e) => updateTypography('nameSize', Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded border border-slate-300"
              />
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Details Size</label>
              <input
                type="number" min={5} max={12} step={0.5}
                value={design.typography?.metaSize || 7}
                onChange={(e) => updateTypography('metaSize', Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded border border-slate-300"
              />
            </div>
          </div>
        </div>

        {/* Uploads: Logo, Signature, Backgrounds */}
        <div>
          <div className="text-xs font-bold text-slate-700 mb-2">Graphics, Signature & Backgrounds</div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
              <Upload className="w-3.5 h-3.5 text-[#112239]" />
              <span className="truncate font-medium">Upload Logo</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadImage(e, setLogoUrl)} />
            </label>
            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
              <Upload className="w-3.5 h-3.5 text-[#112239]" />
              <span className="truncate font-medium">Authorized Signature</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadImage(e, setSignatureUrl)} />
            </label>
            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
              <Upload className="w-3.5 h-3.5 text-[#C9A96E]" />
              <span className="truncate font-medium">Front Background</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadImage(e, setFrontBgUrl)} />
            </label>
            <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 cursor-pointer hover:bg-slate-50">
              <Upload className="w-3.5 h-3.5 text-[#C9A96E]" />
              <span className="truncate font-medium">Back Background</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => uploadImage(e, setBackBgUrl)} />
            </label>
          </div>
        </div>

        {/* Front/Back Copy & Toggles */}
        {side === 'front' ? (
          <div className="space-y-2.5 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="font-bold text-slate-700">Front Content Controls</div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={design.front?.brandTitle || ''}
                onChange={(e) => updateFront('brandTitle', e.target.value)}
                placeholder="Brand Title"
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
              <input
                value={design.front?.tagline || ''}
                onChange={(e) => updateFront('tagline', e.target.value)}
                placeholder="Tagline"
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
              <input
                value={design.front?.signatureLabel || ''}
                onChange={(e) => updateFront('signatureLabel', e.target.value)}
                placeholder="Signature Label"
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
              <input
                value={design.front?.websiteFooter || ''}
                onChange={(e) => updateFront('websiteFooter', e.target.value)}
                placeholder="Website Footer"
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
            </div>
            <div className="flex flex-wrap gap-3 pt-1">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={design.front?.showQr !== false} onChange={(e) => updateFront('showQr', e.target.checked)} />
                <span>Show QR Code</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={design.front?.showSignature !== false} onChange={(e) => updateFront('showSignature', e.target.checked)} />
                <span>Show Signature</span>
              </label>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5 text-xs bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="font-bold text-slate-700">Back Side Policy & Barcode</div>
            <div className="grid grid-cols-2 gap-2">
              <input
                value={design.back?.headerTitle || ''}
                onChange={(e) => updateBack('headerTitle', e.target.value)}
                placeholder="EMPLOYEE ID CARD"
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
              <input
                value={design.back?.footerSlogan || ''}
                onChange={(e) => updateBack('footerSlogan', e.target.value)}
                placeholder="Together We Grow"
                className="px-2.5 py-1.5 rounded border border-slate-300 bg-white"
              />
            </div>
            <textarea
              rows={3}
              value={(design.back?.policyBullets || []).join('\n')}
              onChange={(e) => updateBack('policyBullets', e.target.value.split('\n').filter((x) => x.trim() !== ''))}
              placeholder="One policy line per row"
              className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
            />
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={design.back?.showBarcode !== false} onChange={(e) => updateBack('showBarcode', e.target.checked)} />
              <span>Show Code-128 Barcode</span>
            </label>
          </div>
        )}

        {/* Default checkbox + Save Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
            <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
            <Star className="w-3.5 h-3.5 text-[#C9A96E]" /> Default Template
          </label>
          <div className="flex items-center gap-2">
            {templates.length > 1 && (
              <button
                type="button"
                onClick={deleteCurrent}
                className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 border border-rose-200"
                title="Delete Template"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={() => saveTemplate(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold hover:bg-slate-50"
            >
              <Plus className="w-3.5 h-3.5" /> Save as Copy
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => saveTemplate(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#112239] text-white text-xs font-semibold hover:bg-[#1d3557]"
            >
              <Save className="w-3.5 h-3.5 text-[#E6D5BE]" /> Save Template
            </button>
          </div>
        </div>
      </div>

      {/* Right Interactive Canvas Preview */}
      <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 flex flex-col justify-between shadow-sm">
        <div className="flex items-center justify-between flex-wrap gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <Move className="w-4 h-4 text-[#112239]" />
            <span><strong>Drag any element</strong> directly on the canvas to reposition it.</span>
          </div>
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
            {['front', 'back'].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSide(s)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize transition ${
                  side === s ? 'bg-[#112239] text-white shadow' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {s} Side
              </button>
            ))}
          </div>
        </div>

        {/* Center Canvas */}
        <div className="flex-1 flex flex-col items-center justify-center py-6 bg-gradient-to-br from-slate-50 to-slate-100 rounded-2xl my-4 border border-dashed border-slate-300">
          <Cr80CardRenderer
            side={side}
            orientation={orientation}
            design={design}
            employee={sampleEmployee}
            card={{ card_number: 'SRCL-00001', issue_date: '2025-01-01', expiry_date: '2026-12-31' }}
            logoUrl={logoUrl}
            signatureUrl={signatureUrl}
            frontBackgroundUrl={frontBgUrl}
            backBackgroundUrl={backBgUrl}
            scale={orientation === 'landscape' ? 1.15 : 1.12}
            editable={true}
            selectedElement={selectedElement}
            onSelectElement={setSelectedElement}
            onMoveElement={handleMoveElement}
          />
        </div>

        {/* Visibility toggles + selected coords */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap gap-2">
            {Object.entries(currentElements).map(([key, el]) => (
              <label key={key} className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer ${
                selectedElement === key ? 'border-[#C9A96E] bg-amber-50' : 'border-slate-200 bg-slate-50'
              }`}>
                <input
                  type="checkbox"
                  checked={el?.visible !== false}
                  onChange={(e) => handleMoveElement(side, key, { ...el, visible: e.target.checked })}
                />
                <span className="capitalize">{key}</span>
              </label>
            ))}
          </div>
          {activeTemplate && (
            <button
              type="button"
              onClick={() => loadTemplate(activeTemplate)}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Unsaved
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
