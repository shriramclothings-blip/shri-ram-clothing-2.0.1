import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Barcode,
  Camera,
  CheckCircle2,
  KeyRound,
  QrCode,
  Search,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { api, resolveImageUrl } from '../services/api';

const TABS = [
  { id: 'qr', label: 'QR Code Scan', icon: QrCode },
  { id: 'barcode', label: 'Barcode Scan', icon: Barcode },
  { id: 'manual', label: 'Manual + 2FA', icon: UserCheck },
];

export default function DesktopEmployeeVerifyModal({
  open,
  onClose,
  onVerified,
  isOnline = true,
  notify,
}) {
  const [tab, setTab] = useState('qr');
  const [codeInput, setCodeInput] = useState('');
  const [manualQuery, setManualQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [selectedEmp, setSelectedEmp] = useState(null);
  const [verificationSecret, setVerificationSecret] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [verifyResult, setVerifyResult] = useState(null);
  const [cashierConfirmed, setCashierConfirmed] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraSupported, setCameraSupported] = useState(false);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const scanTimerRef = useRef(null);
  const codeRef = useRef(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const supported = Boolean(
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices?.getUserMedia &&
        'BarcodeDetector' in window
      );
      setCameraSupported(supported);
    }
  }, []);

  const stopCamera = () => {
    if (scanTimerRef.current) {
      clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCodeInput('');
      setManualQuery('');
      setSearchResults([]);
      setSelectedEmp(null);
      setVerificationSecret('');
      setErrorMsg('');
      setVerifyResult(null);
      setCashierConfirmed(false);
    } else {
      setTimeout(() => codeRef.current?.focus(), 80);
    }
    return () => stopCamera();
  }, [open]);

  if (!open) return null;

  const handleCodeVerify = async (methodOverride, rawCode) => {
    if (!isOnline) {
      setErrorMsg('Live server connection is required to verify Employee Privilege eligibility.');
      return;
    }
    const clean = String(rawCode ?? codeInput ?? '').trim();
    if (!clean) {
      setErrorMsg(`Please scan or enter an Employee ID ${methodOverride === 'barcode' ? 'Barcode' : 'QR Code'}.`);
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.post('/v1/employee-benefits/verify', {
        method: methodOverride || tab,
        code: clean,
      });
      const data = res.data;
      if (!data?.verified) {
        setErrorMsg(data?.message || 'Employee verification rejected.');
        return;
      }
      stopCamera();
      setVerifyResult(data);
      setCashierConfirmed(!data.require_cashier_identity_confirmation);
      notify && notify('success', data.message || 'Employee verified');
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Verification failed';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const startCameraScanner = async () => {
    if (!cameraSupported) {
      setErrorMsg('Camera BarcodeDetector is unavailable on this terminal. Use your USB QR/Barcode scanner in the input box below.');
      return;
    }
    stopCamera();
    setErrorMsg('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 50);

      const formats = tab === 'qr' ? ['qr_code'] : ['code_128', 'code_39', 'ean_13', 'qr_code'];
      const detector = new window.BarcodeDetector({ formats });
      scanTimerRef.current = setInterval(async () => {
        if (!videoRef.current || videoRef.current.readyState < 2) return;
        try {
          const hits = await detector.detect(videoRef.current);
          if (hits && hits.length > 0 && hits[0].rawValue) {
            const val = String(hits[0].rawValue).trim();
            stopCamera();
            setCodeInput(val);
            handleCodeVerify(tab, val);
          }
        } catch (_) {}
      }, 320);
    } catch (err) {
      setErrorMsg(`Unable to open camera: ${err.message}. Use hardware scanner input below.`);
      stopCamera();
    }
  };

  const handleManualSearch = async (e) => {
    e && e.preventDefault();
    if (!isOnline) {
      setErrorMsg('Live server connection is required.');
      return;
    }
    const q = manualQuery.trim();
    if (q.length < 2) {
      setErrorMsg('Enter at least 2 characters (Employee ID, name, mobile, or card number).');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setSelectedEmp(null);
    try {
      const res = await api.post('/v1/employee-benefits/verify', {
        method: 'manual',
        action: 'search',
        query: q,
      });
      const rows = res.data?.results || [];
      setSearchResults(rows);
      if (!rows.length) {
        setErrorMsg('No registered employee matched your search.');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Manual employee lookup failed');
    } finally {
      setLoading(false);
    }
  };

  const handleManualVerifyConfirm = async (e) => {
    e.preventDefault();
    if (!selectedEmp) return;
    if (!verificationSecret.trim()) {
      setErrorMsg('Enter Employee Security PIN, Registered Email, or Last 4 Phone Digits for 2-factor check.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.post('/v1/employee-benefits/verify', {
        method: 'manual',
        action: 'verify',
        employee_id: selectedEmp.id,
        verification_secret: verificationSecret.trim(),
      });
      const data = res.data;
      if (!data?.verified) {
        setErrorMsg(data?.message || 'Manual verification rejected');
        return;
      }
      setVerifyResult(data);
      setCashierConfirmed(!data.require_cashier_identity_confirmation);
      notify && notify('success', data.message || 'Employee verified');
    } catch (err) {
      setErrorMsg(err.response?.data?.message || err.message || 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmApply = () => {
    if (!verifyResult?.verified) return;
    if (verifyResult.require_cashier_identity_confirmation && !cashierConfirmed) {
      setErrorMsg('Please confirm the employee face/ID identity checkbox before applying discount.');
      return;
    }
    onVerified({
      employee: verifyResult.employee,
      card: verifyResult.card,
      verification_method: verifyResult.verification_method || tab,
      verification_ref: verifyResult.verification_ref,
      cashier_confirmed_identity: Boolean(cashierConfirmed),
      discount_percent: Number(verifyResult.discount_percent || 20),
      usage: verifyResult.usage || null,
      self_purchase_flagged: Boolean(verifyResult.self_purchase_flagged),
    });
    onClose();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999,
        background: 'rgba(17, 19, 23, 0.72)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 18,
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 640,
          maxHeight: '92vh',
          overflowY: 'auto',
          borderRadius: 16,
          overflow: 'hidden',
          border: '1px solid rgba(230, 193, 122, 0.35)',
        }}
      >
        {/* Obsidian + Gold Header */}
        <div
          style={{
            background: 'linear-gradient(135deg, #111317 0%, #1F232C 100%)',
            color: '#FFFFFF',
            padding: '16px 20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid rgba(230, 193, 122, 0.28)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'var(--gold-gradient)',
                color: '#111317',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Award size={20} />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 800, letterSpacing: '-0.01em' }}>
                Employee Privilege Verification
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--gold-accent)', fontWeight: 600 }}>
                Shri Ram Clothings — Flat 20% Employee Benefit
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.1)',
              border: 'none',
              borderRadius: 8,
              color: '#FFF',
              width: 30,
              height: 30,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {!isOnline && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: '#FEE2E2',
                color: '#991B1B',
                fontSize: 12.5,
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <ShieldAlert size={16} /> Offline Mode: Live server verification is required to unlock employee privilege discounts.
            </div>
          )}

          {errorMsg && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: '#FEE2E2',
                color: '#991B1B',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              {errorMsg}
            </div>
          )}

          {/* STEP 2: Verified Employee Preview & Identity Match Confirmation */}
          {verifyResult ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  background: '#ECFDF5',
                  border: '1px solid #A7F3D0',
                  borderRadius: 12,
                  padding: 14,
                  display: 'flex',
                  gap: 14,
                  alignItems: 'center',
                }}
              >
                {verifyResult.employee?.profile_photo_url ? (
                  <img
                    src={resolveImageUrl(verifyResult.employee.profile_photo_url)}
                    alt={verifyResult.employee?.name}
                    style={{
                      width: 68,
                      height: 68,
                      borderRadius: 12,
                      objectFit: 'cover',
                      border: '2px solid #059669',
                      flexShrink: 0,
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: 68,
                      height: 68,
                      borderRadius: 12,
                      background: '#111317',
                      color: '#E6C17A',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 22,
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    {(verifyResult.employee?.name || 'E').charAt(0).toUpperCase()}
                  </div>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 16, fontWeight: 800, color: '#065F46' }}>
                      {verifyResult.employee?.name}
                    </span>
                    <span className="badge badge-green">
                      <CheckCircle2 size={11} /> ELIGIBLE ({verifyResult.discount_percent || 20}% OFF)
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: '#047857', fontWeight: 600, marginTop: 3 }}>
                    {verifyResult.employee?.employee_code || `EMP-${verifyResult.employee?.id}`} ·{' '}
                    {verifyResult.employee?.designation || verifyResult.employee?.role || 'Staff'} ·{' '}
                    {verifyResult.employee?.department || 'General'} ·{' '}
                    {verifyResult.employee?.branch_name || 'Main Branch'}
                  </div>
                  {verifyResult.card && (
                    <div style={{ fontSize: 11.5, color: '#065F46', marginTop: 3 }}>
                      Card #: <strong>{verifyResult.card.card_number}</strong> · Status: <strong>{verifyResult.card.status}</strong> · Used Today: <strong>{verifyResult.usage?.orders_today || 0}</strong> orders
                    </div>
                  )}
                </div>
              </div>

              {verifyResult.self_purchase_flagged && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: '#FEF3C7',
                    border: '1px solid #F59E0B',
                    color: '#92400E',
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  Self-Checkout Alert: The verified employee matches the signed-in cashier account. This bill will be flagged for audit visibility.
                </div>
              )}

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '11px 12px',
                  borderRadius: 10,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-color)',
                  cursor: 'pointer',
                  fontSize: 12.5,
                  fontWeight: 600,
                }}
              >
                <input
                  type="checkbox"
                  checked={cashierConfirmed}
                  onChange={(e) => setCashierConfirmed(e.target.checked)}
                  style={{ width: 17, height: 17 }}
                />
                <span>
                  I confirm that I visually inspected the employee photo / ID card and verified cardholder identity.
                </span>
              </label>

              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    setVerifyResult(null);
                    setErrorMsg('');
                  }}
                >
                  Verify Another Employee
                </button>
                <button
                  type="button"
                  className="btn btn-gold"
                  onClick={handleConfirmApply}
                  disabled={verifyResult.require_cashier_identity_confirmation && !cashierConfirmed}
                >
                  <CheckCircle2 size={15} /> Apply Flat {verifyResult.discount_percent || 20}% Discount
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Verification Method Tabs */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                {TABS.map((t) => {
                  const Icon = t.icon;
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        stopCamera();
                        setTab(t.id);
                        setErrorMsg('');
                        setTimeout(() => codeRef.current?.focus(), 60);
                      }}
                      className={active ? 'btn btn-navy' : 'btn btn-outline'}
                      style={{ padding: '9px 10px', fontSize: 12 }}
                    >
                      <Icon size={14} /> {t.label}
                    </button>
                  );
                })}
              </div>

              {(tab === 'qr' || tab === 'barcode') && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                    }}
                  >
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {tab === 'qr'
                        ? 'Scan employee ID Card QR code via webcam or USB 2D scanner.'
                        : 'Scan Code-128 Employee ID Barcode printed on the back of card.'}
                    </div>
                    {!cameraActive ? (
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ padding: '5px 10px', fontSize: 11.5 }}
                        onClick={startCameraScanner}
                        disabled={!isOnline}
                      >
                        <Camera size={13} /> Open Camera
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-danger"
                        style={{ padding: '5px 10px', fontSize: 11.5 }}
                        onClick={stopCamera}
                      >
                        Stop Camera
                      </button>
                    )}
                  </div>

                  {cameraActive && (
                    <div style={{ borderRadius: 12, overflow: 'hidden', background: '#000', position: 'relative' }}>
                      <video ref={videoRef} style={{ width: '100%', maxHeight: 240, objectFit: 'cover', display: 'block' }} muted playsInline />
                      <div
                        style={{
                          position: 'absolute',
                          bottom: 8,
                          left: 8,
                          right: 8,
                          textAlign: 'center',
                          fontSize: 11,
                          color: '#FFF',
                          background: 'rgba(0,0,0,0.65)',
                          padding: '4px 8px',
                          borderRadius: 6,
                        }}
                      >
                        Hold Employee ID {tab === 'qr' ? 'QR Code' : 'Barcode'} steady inside the frame...
                      </div>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleCodeVerify(tab, codeInput);
                    }}
                    style={{ display: 'flex', gap: 8 }}
                  >
                    <input
                      ref={codeRef}
                      type="text"
                      className="input"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      placeholder={
                        tab === 'qr'
                          ? 'Focus here & scan QR code or paste verify URL / QR token...'
                          : 'Focus here & scan employee barcode (e.g. SRCL-00001 / SRC-ID-...)...'
                      }
                      disabled={loading}
                    />
                    <button type="submit" className="btn btn-navy" disabled={loading || !isOnline} style={{ whiteSpace: 'nowrap' }}>
                      {loading ? 'Verifying...' : 'Verify Card'}
                    </button>
                  </form>
                </div>
              )}

              {tab === 'manual' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <form onSubmit={handleManualSearch} style={{ display: 'flex', gap: 8 }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                      <Search size={14} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-muted)' }} />
                      <input
                        ref={codeRef}
                        type="text"
                        className="input"
                        style={{ paddingLeft: 32 }}
                        value={manualQuery}
                        onChange={(e) => setManualQuery(e.target.value)}
                        placeholder="Search by Name, EMP-ID, Card No, or Mobile..."
                      />
                    </div>
                    <button type="submit" className="btn btn-navy" disabled={loading || !isOnline}>
                      {loading ? 'Searching...' : 'Find Employee'}
                    </button>
                  </form>

                  {searchResults.length > 0 && (
                    <div style={{ maxHeight: 190, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {searchResults.map((emp) => {
                        const isSel = selectedEmp?.id === emp.id;
                        return (
                          <div
                            key={emp.id}
                            onClick={() => {
                              setSelectedEmp(emp);
                              setVerificationSecret('');
                              setErrorMsg('');
                            }}
                            style={{
                              padding: '9px 12px',
                              borderRadius: 10,
                              border: isSel ? '2px solid #111317' : '1px solid var(--border-color)',
                              background: isSel ? 'var(--bg-subtle)' : 'var(--bg-card)',
                              cursor: 'pointer',
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                              {emp.profile_photo_url ? (
                                <img
                                  src={resolveImageUrl(emp.profile_photo_url)}
                                  alt={emp.name}
                                  style={{ width: 34, height: 34, borderRadius: 999, objectFit: 'cover' }}
                                />
                              ) : (
                                <div
                                  style={{
                                    width: 34,
                                    height: 34,
                                    borderRadius: 999,
                                    background: '#111317',
                                    color: '#E6C17A',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontWeight: 800,
                                    fontSize: 13,
                                  }}
                                >
                                  {(emp.name || 'E').charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div>
                                <div style={{ fontWeight: 700, fontSize: 13 }}>{emp.name}</div>
                                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                  {emp.employee_code || `EMP-${emp.id}`} · {emp.designation || emp.role} · {emp.branch_name || 'Main Branch'}
                                </div>
                              </div>
                            </div>
                            <span className={`badge ${emp.card_status === 'active' ? 'badge-green' : 'badge-amber'}`}>
                              {emp.card_number || 'No Card'} ({emp.card_status || 'N/A'})
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {selectedEmp && (
                    <form
                      onSubmit={handleManualVerifyConfirm}
                      style={{
                        padding: 12,
                        borderRadius: 10,
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-color)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <KeyRound size={14} /> 2-Factor Employee Identity Check for {selectedEmp.name}
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <input
                          type="password"
                          className="input"
                          value={verificationSecret}
                          onChange={(e) => setVerificationSecret(e.target.value)}
                          placeholder="Enter Last 4 Phone Digits, Email, or Employee PIN"
                        />
                        <button type="submit" className="btn btn-gold" disabled={loading} style={{ whiteSpace: 'nowrap' }}>
                          {loading ? 'Checking...' : 'Verify Identity'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
