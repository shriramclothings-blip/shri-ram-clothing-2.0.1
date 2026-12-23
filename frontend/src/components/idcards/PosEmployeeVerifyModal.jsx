import React, { useEffect, useRef, useState } from 'react';
import {
  X, QrCode, ScanLine, Search, CheckCircle2, AlertTriangle,
  ShieldCheck, Camera, UserCheck, Loader2,
} from 'lucide-react';
import jsQR from 'jsqr';
import api from '../../utils/api';
import toast from 'react-hot-toast';

const METHODS = [
  { key: 'qr', label: 'Method 1: QR Scan', Icon: QrCode },
  { key: 'barcode', label: 'Method 2: ID Barcode', Icon: ScanLine },
  { key: 'manual', label: 'Method 3: Manual Verify', Icon: Search },
];

export default function PosEmployeeVerifyModal({ open, onClose, onVerified }) {
  const [method, setMethod] = useState('qr');
  const [codeInput, setCodeInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifiedData, setVerifiedData] = useState(null);
  const [cashierConfirmed, setCashierConfirmed] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');

  // Manual search state
  const [manualQuery, setManualQuery] = useState('');
  const [matches, setMatches] = useState([]);
  const [selectedMatch, setSelectedMatch] = useState(null);
  const [challengeSecret, setChallengeSecret] = useState('');

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setVerifiedData(null);
      setCodeInput('');
      setManualQuery('');
      setMatches([]);
      setSelectedMatch(null);
      setChallengeSecret('');
      setCashierConfirmed(false);
      setCameraError('');
    }
    return () => stopCamera();
  }, [open]);

  const startQrCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access unavailable in this browser. Use a handheld scanner or paste QR link below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          const scanFrame = () => {
            const v = videoRef.current;
            const c = canvasRef.current;
            if (!v || !c || !streamRef.current) return;
            if (v.readyState === v.HAVE_ENOUGH_DATA) {
              c.width = v.videoWidth;
              c.height = v.videoHeight;
              const ctx = c.getContext('2d');
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                stopCamera();
                setCodeInput(decoded.data);
                runCodeVerify('qr', decoded.data);
                return;
              }
            }
            rafRef.current = requestAnimationFrame(scanFrame);
          };
          rafRef.current = requestAnimationFrame(scanFrame);
        }
      }, 150);
    } catch (err) {
      setCameraError('Unable to access camera. Check permissions or use scanner/code input below.');
    }
  };

  const runCodeVerify = async (verifyMethod, rawCode) => {
    const val = String(rawCode || codeInput || '').trim();
    if (!val) return toast.error('Scan or enter an Employee ID QR / Barcode');
    setVerifying(true);
    try {
      const res = await api.post('/v1/employee-benefits/verify', {
        method: verifyMethod,
        code: val,
      });
      setVerifiedData(res.data);
      setCashierConfirmed(!res.data.require_cashier_identity_confirmation);
      toast.success(`Verified: ${res.data.employee?.name}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Employee verification failed');
      setVerifiedData(null);
    } finally {
      setVerifying(false);
    }
  };

  const searchManual = async (q) => {
    setManualQuery(q);
    if (q.trim().length < 2) { setMatches([]); return; }
    try {
      const res = await api.post('/v1/employee-benefits/verify', {
        method: 'manual',
        action: 'search',
        query: q.trim(),
      });
      setMatches(res.data?.matches || []);
    } catch { setMatches([]); }
  };

  const runManualVerify = async (e) => {
    e.preventDefault();
    if (!selectedMatch?.id) return toast.error('Select a matching employee record first');
    if (!challengeSecret.trim()) return toast.error('Enter Employee ID or last 4 digits of mobile number');
    setVerifying(true);
    try {
      const res = await api.post('/v1/employee-benefits/verify', {
        method: 'manual',
        employee_id: selectedMatch.id,
        verification_secret: challengeSecret.trim(),
      });
      setVerifiedData(res.data);
      setCashierConfirmed(!res.data.require_cashier_identity_confirmation);
      toast.success(`Verified: ${res.data.employee?.name}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Manual verification failed');
    } finally {
      setVerifying(false);
    }
  };

  const confirmAndApply = () => {
    if (!verifiedData?.verified) return;
    if (verifiedData.require_cashier_identity_confirmation && !cashierConfirmed) {
      return toast.error('Please confirm the cardholder photograph & identity match.');
    }
    onVerified?.({
      employee_id: verifiedData.employee.id,
      card_id: verifiedData.card?.id || null,
      verification_method: verifiedData.verification_method || method,
      verification_ref: verifiedData.verification_ref,
      cashier_confirmed_identity: cashierConfirmed,
      discount_percent: verifiedData.discount_percent,
      employee: verifiedData.employee,
      card: verifiedData.card,
      self_purchase_flagged: verifiedData.self_purchase_flagged,
    });
    onClose?.();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-6 py-4 bg-[#112239] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#E6D5BE]" />
            <div>
              <h3 className="text-base font-bold">EMPLOYEE DISCOUNT / VERIFY EMPLOYEE</h3>
              <p className="text-[11px] text-[#E6D5BE]/85">Exclusive Employee Privilege Program • Centralized Verification</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          {/* Method Switcher */}
          <div className="grid grid-cols-3 gap-2 bg-slate-100 p-1.5 rounded-xl">
            {METHODS.map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => { stopCamera(); setMethod(key); setCodeInput(''); setVerifiedData(null); }}
                className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition ${
                  method === key ? 'bg-[#112239] text-white shadow' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>

          {/* METHOD 1: QR SCANNER */}
          {method === 'qr' && !verifiedData && (
            <div className="space-y-3">
              <div className="rounded-xl bg-slate-900 text-white p-4 text-center space-y-3">
                {cameraActive ? (
                  <div className="relative max-w-xs mx-auto rounded-xl overflow-hidden border-2 border-[#C9A96E]">
                    <video ref={videoRef} className="w-full h-52 object-cover" muted playsInline />
                    <canvas ref={canvasRef} className="hidden" />
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="mt-2 mb-2 px-3 py-1 rounded-lg bg-rose-600 text-xs font-bold"
                    >
                      Stop Camera
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={startQrCamera}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#C9A96E] text-[#112239] text-xs font-extrabold"
                  >
                    <Camera className="w-4 h-4" /> Activate QR Camera Scanner
                  </button>
                )}
                {cameraError && <p className="text-xs text-amber-300">{cameraError}</p>}
              </div>

              <div className="flex gap-2">
                <input
                  autoFocus
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && runCodeVerify('qr')}
                  placeholder="Scan QR with handheld reader or paste https://shriramclothings.in/verify/..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none"
                />
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => runCodeVerify('qr')}
                  className="px-4 py-2 rounded-xl bg-[#112239] text-white text-xs font-bold"
                >
                  {verifying ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Verify QR'}
                </button>
              </div>
            </div>
          )}

          {/* METHOD 2: BARCODE SCANNER */}
          {method === 'barcode' && !verifiedData && (
            <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="text-xs font-semibold text-slate-700">
                Scan the Code-128 Barcode printed on the back of the Employee ID Card (e.g. <code>SRCL-00001</code>).
              </div>
              <div className="flex gap-2">
                <input
                  autoFocus
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  onKeyDown={(e) => e.key === 'Enter' && runCodeVerify('barcode')}
                  placeholder="Focus here & scan ID card barcode..."
                  className="flex-1 px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-mono uppercase bg-white outline-none"
                />
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => runCodeVerify('barcode')}
                  className="px-5 py-2.5 rounded-xl bg-[#112239] text-white text-xs font-bold"
                >
                  {verifying ? 'Checking…' : 'Verify Barcode'}
                </button>
              </div>
            </div>
          )}

          {/* METHOD 3: MANUAL EMPLOYEE VERIFICATION */}
          {method === 'manual' && !verifiedData && (
            <form onSubmit={runManualVerify} className="space-y-3">
              <input
                value={manualQuery}
                onChange={(e) => searchManual(e.target.value)}
                placeholder="Search by Employee ID, Mobile, Name, or Card Number…"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs outline-none"
              />
              {matches.length > 0 && (
                <div className="max-h-44 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {matches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMatch(m)}
                      className={`w-full p-2.5 text-left flex items-center justify-between text-xs hover:bg-slate-50 ${
                        selectedMatch?.id === m.id ? 'bg-amber-50' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <img src={m.photo_url || '/logo-dark.png'} alt="" className="w-8 h-8 rounded-lg object-cover border border-slate-200" />
                        <div>
                          <div className="font-bold text-slate-900">{m.name}</div>
                          <div className="text-[11px] text-slate-500">{m.employee_code} · {m.department} · {m.phone || '—'}</div>
                        </div>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-[#112239]">{m.card_number || 'No Card'}</span>
                    </button>
                  ))}
                </div>
              )}
              {selectedMatch && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="text-xs font-bold text-[#112239]">
                    Selected: {selectedMatch.name} ({selectedMatch.employee_code})
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={challengeSecret}
                      onChange={(e) => setChallengeSecret(e.target.value)}
                      placeholder="Confirm last 4 mobile digits OR Employee ID"
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white outline-none"
                    />
                    <button
                      type="submit"
                      disabled={verifying}
                      className="px-4 py-2 rounded-lg bg-[#112239] text-white text-xs font-bold"
                    >
                      {verifying ? 'Verifying…' : 'Verify Employee'}
                    </button>
                  </div>
                </div>
              )}
            </form>
          )}

          {/* VERIFIED EMPLOYEE RESULT */}
          {verifiedData?.verified && (
            <div className="rounded-2xl border-2 border-emerald-500/60 bg-emerald-50/50 p-4 space-y-4">
              <div className="flex items-start gap-4">
                <img
                  src={verifiedData.employee.photo_url || '/logo-dark.png'}
                  alt={verifiedData.employee.name}
                  className="w-16 h-20 rounded-xl object-cover border-2 border-[#112239] bg-white shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" /> ELIGIBLE • FLAT {verifiedData.discount_percent}% OFF
                    </span>
                    {verifiedData.self_purchase_flagged && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold border border-amber-300">
                        <AlertTriangle className="w-3 h-3" /> Self-Purchase Flagged
                      </span>
                    )}
                  </div>
                  <h4 className="text-base font-extrabold text-slate-900 mt-1">{verifiedData.employee.name}</h4>
                  <div className="text-xs text-slate-600">
                    {verifiedData.employee.designation || verifiedData.employee.role} • {verifiedData.employee.department || 'Staff'} • {verifiedData.employee.branch_name}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Emp ID: <strong className="font-mono">{verifiedData.employee.employee_code}</strong> · Account: <strong className="uppercase">{verifiedData.employee.employment_status}</strong>
                    {verifiedData.card && <> · Card: <strong className="font-mono">{verifiedData.card.card_number}</strong></>}
                  </div>
                </div>
              </div>

              {verifiedData.require_cashier_identity_confirmation && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white border border-emerald-200 cursor-pointer text-xs text-slate-800">
                  <input
                    type="checkbox"
                    checked={cashierConfirmed}
                    onChange={(e) => setCashierConfirmed(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    <strong className="text-[#112239]">Cashier Identity Confirmation:</strong> I confirm the physical person present at the billing counter matches the verified employee photograph &amp; identity above.
                  </span>
                </label>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => { setVerifiedData(null); setCodeInput(''); }}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold hover:bg-white"
                >
                  Scan Different Employee
                </button>
                <button
                  type="button"
                  onClick={confirmAndApply}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-700 text-white text-xs font-extrabold hover:bg-emerald-800"
                >
                  <UserCheck className="w-4 h-4" /> Apply Flat {verifiedData.discount_percent}% Employee Discount
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
