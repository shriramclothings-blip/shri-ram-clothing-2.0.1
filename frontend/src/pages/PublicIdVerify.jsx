import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { CheckCircle2, AlertTriangle, XCircle, ShieldCheck, Building2, Calendar, CreditCard, RefreshCw } from 'lucide-react';
import api from '../utils/api';

const STATUS_THEMES = {
  GREEN: {
    bg: 'from-emerald-950/90 via-emerald-900/80 to-slate-900',
    badgeBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
    ring: 'ring-emerald-400/40',
    Icon: CheckCircle2,
    iconColor: 'text-emerald-400',
  },
  ORANGE: {
    bg: 'from-amber-950/90 via-amber-900/75 to-slate-900',
    badgeBg: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
    ring: 'ring-amber-400/40',
    Icon: AlertTriangle,
    iconColor: 'text-amber-400',
  },
  RED: {
    bg: 'from-rose-950/90 via-rose-900/75 to-slate-900',
    badgeBg: 'bg-rose-500/20 text-rose-300 border-rose-400/50',
    ring: 'ring-rose-400/40',
    Icon: XCircle,
    iconColor: 'text-rose-400',
  },
};

export default function PublicIdVerify() {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const verify = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/v1/id-cards/verify/${encodeURIComponent(token || '')}`);
      setData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to verify ID card at this time.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) verify();
  }, [token]);

  const indicator = data?.indicator_color || 'RED';
  const theme = STATUS_THEMES[indicator] || STATUS_THEMES.RED;
  const Icon = theme.Icon;
  const emp = data?.employee;
  const card = data?.card;

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl overflow-hidden shadow-2xl border border-slate-700/60 bg-slate-900/95">
        {/* Top Brand Bar */}
        <div className="px-6 py-4 bg-[#112239] border-b border-[#C9A96E]/30 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/logo-light.png" alt="Shri Ram Clothings" className="h-9 object-contain" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
            <div>
              <div className="text-sm font-bold tracking-wide text-[#E6D5BE]">SHRI RAM CLOTHINGS</div>
              <div className="text-[11px] text-slate-300">Official Digital ID Verification</div>
            </div>
          </div>
          <button
            onClick={verify}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-[#E6D5BE] transition"
            title="Re-verify"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {loading ? (
          <div className="p-10 text-center space-y-3">
            <ShieldCheck className="w-10 h-10 text-[#C9A96E] mx-auto animate-pulse" />
            <div className="text-sm text-slate-300">Verifying against centralized identity database…</div>
          </div>
        ) : error ? (
          <div className="p-8 text-center space-y-4">
            <XCircle className="w-12 h-12 text-rose-400 mx-auto" />
            <div className="text-base font-semibold text-white">Verification Error</div>
            <p className="text-sm text-slate-400">{error}</p>
          </div>
        ) : (
          <div>
            {/* Status Banner */}
            <div className={`bg-gradient-to-br ${theme.bg} p-6 border-b border-slate-700/60`}>
              <div className="flex items-center gap-4">
                <div className={`p-3 rounded-2xl bg-black/30 ring-2 ${theme.ring}`}>
                  <Icon className={`w-9 h-9 ${theme.iconColor}`} />
                </div>
                <div className="flex-1 min-w-0">
                  <span className={`inline-block px-3 py-1 rounded-full text-xs font-extrabold tracking-wider border ${theme.badgeBg}`}>
                    {data?.status_label || 'INVALID'}
                  </span>
                  <p className="text-xs text-slate-200 mt-2 leading-relaxed">{data?.message}</p>
                </div>
              </div>
            </div>

            {emp && card ? (
              <div className="p-6 space-y-5">
                {/* Employee Profile Header */}
                <div className="flex items-center gap-4">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden bg-slate-800 border-2 border-[#C9A96E]/60 flex items-center justify-center shrink-0">
                    {emp.photo_url ? (
                      <img src={emp.photo_url} alt={emp.full_name} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xl font-extrabold text-[#C9A96E]">
                        {String(emp.full_name || 'SR').slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h1 className="text-xl font-extrabold text-white truncate">{emp.full_name}</h1>
                    <p className="text-sm font-semibold text-[#C9A96E]">{emp.designation || card.category_name}</p>
                    <div className="text-xs text-slate-400 mt-1 flex flex-wrap gap-2">
                      <span>{emp.department || 'Operations'}</span>
                      <span>•</span>
                      <span>{emp.branch_name || 'Main Branch'}</span>
                    </div>
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-2 gap-3 bg-slate-800/60 border border-slate-700/60 rounded-2xl p-4 text-xs">
                  <div>
                    <div className="text-slate-400 flex items-center gap-1"><Building2 className="w-3.5 h-3.5" /> Company</div>
                    <div className="font-semibold text-white mt-0.5">{emp.company_name}</div>
                  </div>
                  <div>
                    <div className="text-slate-400 flex items-center gap-1"><CreditCard className="w-3.5 h-3.5" /> Card Number</div>
                    <div className="font-bold text-[#E6D5BE] mt-0.5">{card.card_number}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Employee ID</div>
                    <div className="font-semibold text-white mt-0.5">{emp.employee_code}</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Card Category</div>
                    <div className="font-semibold text-white mt-0.5">{card.category_name}</div>
                  </div>
                  <div>
                    <div className="text-slate-400 flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> Issue Date</div>
                    <div className="font-semibold text-white mt-0.5">
                      {card.issue_date ? new Date(card.issue_date).toLocaleDateString('en-GB') : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 flex items-center gap-1"><Calendar className="w-3.5 h-3.5" /> Expiry Date</div>
                    <div className="font-semibold text-white mt-0.5">
                      {card.expiry_date ? new Date(card.expiry_date).toLocaleDateString('en-GB') : 'No Expiry'}
                    </div>
                  </div>
                </div>

                {data?.sensitive_fields_included && (
                  <div className="bg-emerald-950/30 border border-emerald-700/40 rounded-2xl p-4 text-xs space-y-1.5">
                    <div className="font-bold text-emerald-300 uppercase tracking-wider text-[10px]">
                      Authorized Staff Restricted Details
                    </div>
                    {emp.phone && <div><span className="text-slate-400">Mobile:</span> {emp.phone}</div>}
                    {emp.email && <div><span className="text-slate-400">Email:</span> {emp.email}</div>}
                    {emp.blood_group && <div><span className="text-slate-400">Blood Group:</span> {emp.blood_group}</div>}
                    {emp.emergency_contact && <div><span className="text-slate-400">Emergency:</span> {emp.emergency_contact}</div>}
                    {emp.residential_address && <div><span className="text-slate-400">Address:</span> {emp.residential_address}</div>}
                  </div>
                )}
              </div>
            ) : (
              <div className="p-6 text-center text-sm text-slate-400">
                No matching employee ID card record exists for reference <code className="text-rose-300">{token}</code>.
              </div>
            )}

            {/* Audit Footer */}
            <div className="px-6 py-4 bg-slate-950/60 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <div>Ref: <span className="font-mono text-slate-200">{data?.verification_ref || '—'}</span></div>
              <div>{data?.verified_at ? new Date(data.verified_at).toLocaleString('en-IN') : ''}</div>
              <Link to="/" className="text-[#C9A96E] hover:underline font-medium">
                Shri Ram Clothings Store →
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
