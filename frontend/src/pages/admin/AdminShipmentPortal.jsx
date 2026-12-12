import React, { useMemo } from 'react';
import {
  Truck, Warehouse, PackageCheck, Send, RotateCcw, Users,
  BarChart3, ExternalLink, Settings as SettingsIcon, MapPin,
} from 'lucide-react';

/**
 * Shri Ram Clothings Shipment Portal — Admin Integration
 *
 * This page lives inside the existing main-website admin dashboard and acts
 * as the control centre entry point for the separately deployed Shipment
 * & Logistics Management Portal. It does not duplicate any portal
 * functionality — it provides quick navigation and the secure
 * "OPEN SHIPMENT PORTAL" bridge.
 *
 * The Shipment Portal is an independent frontend that talks to the same
 * central backend and database. Opening it passes the current admin session
 * token via a URL hash fragment (never a query string) so authorised
 * administrators can enter the portal without separate credentials.
 */

const SHIPMENT_PORTAL_URL =
  import.meta?.env?.VITE_SHIPMENT_PORTAL_URL ||
  'https://shipment.shriramclothings.in';

const getAuthToken = () => {
  try {
    return (
      localStorage.getItem('noren_token') ||   // main website auth key
      localStorage.getItem('token') ||
      sessionStorage.getItem('noren_token') ||
      ''
    );
  } catch {
    return '';
  }
};

const MODULES = [
  { icon: Truck,          title: 'Shipment Dashboard', desc: 'Live statistics, courier performance, financials' },
  { icon: Truck,          title: 'All Shipments',      desc: 'Complete shipment lifecycle management' },
  { icon: Send,           title: 'Courier Partners',    desc: 'Multi-courier configuration and manual booking' },
  { icon: Warehouse,      title: 'Warehouse & Packing',desc: 'Picking, packing, QC and packing queues' },
  { icon: MapPin,         title: 'Dispatch',           desc: 'Manifests, pickup scheduling, handover confirmation' },
  { icon: PackageCheck,   title: 'Delivery Tracking',  desc: 'Normalized tracking timeline for every shipment' },
  { icon: RotateCcw,      title: 'Returns & RTO',     desc: 'Return approvals, reverse pickup, warehouse receipt' },
  { icon: Users,          title: 'Staff Management',   desc: 'Roles, granular permissions, activation control' },
  { icon: BarChart3,      title: 'Reports',            desc: 'Courier performance, COD reconciliation, CSV export' },
  { icon: SettingsIcon,   title: 'Portal Settings',    desc: 'Profile and system configuration' },
];

export default function AdminShipmentPortal() {
  const portalUrl = useMemo(() => {
    const token = getAuthToken();
    // Token passed in the hash fragment: not sent to servers, not in referrer
    return token ? `${SHIPMENT_PORTAL_URL}/#auth=${token}` : SHIPMENT_PORTAL_URL;
  }, []);

  const openPortal = () => {
    window.open(portalUrl, '_blank', 'noopener');
  };

  return (
    <div style={{ padding: 8 }}>
      {/* Hero / Open Portal */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0c4a6e 0%, #0369a1 100%)',
          borderRadius: 18,
          padding: '32px 28px',
          marginBottom: 20,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div style={{ maxWidth: 520 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
            <div
              style={{
                width: 46, height: 46, borderRadius: 12,
                background: 'rgba(255,255,255,0.15)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <Truck size={24} color="#fff" />
            </div>
            <h2 style={{ color: '#fff', margin: 0, fontSize: 22, fontWeight: 800 }}>
              Shipment & Logistics Management
            </h2>
          </div>
          <p style={{ color: '#bae6fd', margin: 0, fontSize: 13, lineHeight: 1.6 }}>
            Enterprise-grade portal for the complete shipment lifecycle — order
            sync, packing, courier booking, dispatch, tracking, returns and
            reconciliation. Operates on the existing Shri Ram Clothings backend and database
            with role-based access control.
          </p>
        </div>

        <button
          onClick={openPortal}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
            background: '#fff',
            color: '#0369a1',
            border: 'none',
            borderRadius: 12,
            padding: '14px 28px',
            fontSize: 15,
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 10px 25px rgba(0,0,0,0.25)',
          }}
        >
          <ExternalLink size={18} />
          OPEN SHIPMENT PORTAL
        </button>
      </div>

      {/* Module Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
          gap: 14,
        }}
      >
        {MODULES.map((m) => (
          <div
            key={m.title}
            onClick={openPortal}
            style={{
              background: '#0f172a',
              border: '1px solid #1e293b',
              borderRadius: 14,
              padding: 18,
              cursor: 'pointer',
            }}
          >
            <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 10 }}>
              <div
                style={{
                  width: 38, height: 38, borderRadius: 10,
                  background: 'rgba(3,105,161,0.18)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                <m.icon size={19} color="#38bdf8" />
              </div>
              <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#f1f5f9' }}>
                {m.title}
              </h3>
            </div>
            <p style={{ margin: 0, fontSize: 12, color: '#64748b', lineHeight: 1.5 }}>
              {m.desc}
            </p>
          </div>
        ))}
      </div>

      {/* Security note */}
      <div
        style={{
          marginTop: 20,
          background: 'rgba(3,105,161,0.08)',
          border: '1px solid rgba(3,105,161,0.25)',
          borderRadius: 12,
          padding: '14px 16px',
          fontSize: 12,
          color: '#94a3b8',
          lineHeight: 1.6,
        }}
      >
        <strong style={{ color: '#38bdf8' }}>Secure single sign-on:</strong> the
        portal shares the existing Shri Ram Clothings authentication system — no separate
        passwords. Your session is passed securely in the URL fragment and
        never stored by the portal beyond the browser session. Staff accounts,
        roles and permissions are managed inside the portal's Staff module.
      </div>
    </div>
  );
}
