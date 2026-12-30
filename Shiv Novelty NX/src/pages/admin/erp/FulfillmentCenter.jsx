/**
 * NOREN Fulfillment Center
 * Top-level shell that hosts Dashboard / Orders / COD / Order Detail.
 * Registered in AdminDashboard as case 'fulfillment'.
 */
import { useState } from 'react';
import { LayoutDashboard, Package, Banknote, ArrowLeft } from 'lucide-react';
import FulfillmentDashboard  from './FulfillmentDashboard';
import FulfillmentOrders     from './FulfillmentOrders';
import FulfillmentCOD        from './FulfillmentCOD';
import FulfillmentOrderDetail from './FulfillmentOrderDetail';

const TABS = [
  { key: 'dashboard', label: 'Dashboard',  icon: LayoutDashboard },
  { key: 'orders',    label: 'All Orders', icon: Package          },
  { key: 'cod',       label: 'COD',        icon: Banknote         },
];

export default function FulfillmentCenter() {
  const [tab,         setTab]         = useState('dashboard');
  const [viewOrderId, setViewOrderId] = useState(null);

  const goToOrder = (id) => { setViewOrderId(id); setTab('detail'); };
  const backToList = () => { setViewOrderId(null); setTab('orders'); };

  return (
    <div style={{ minHeight: '100vh', background: '#0f172a', display: 'flex', flexDirection: 'column' }}>
      {/* Tab bar */}
      <div style={{ background: '#1e293b', borderBottom: '1px solid rgba(255,255,255,0.07)', padding: '0 24px', display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', minHeight: 50 }}>
        {/* Back button when viewing detail */}
        {tab === 'detail' && (
          <button onClick={backToList} style={{ padding: '6px 12px', background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, marginRight: 8 }}>
            <ArrowLeft size={14} /> Back to Orders
          </button>
        )}

        {TABS.map(t => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button key={t.key} onClick={() => { setTab(t.key); setViewOrderId(null); }}
              style={{
                padding: '14px 18px', background: 'transparent', border: 'none',
                borderBottom: active ? '2px solid #c9a96e' : '2px solid transparent',
                color: active ? '#c9a96e' : '#64748b',
                fontSize: 13, fontWeight: active ? 700 : 500,
                cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 7,
                transition: 'color 0.15s',
              }}>
              <Icon size={14} /> {t.label}
            </button>
          );
        })}

        {tab === 'detail' && viewOrderId && (
          <div style={{ marginLeft: 'auto', padding: '14px 0', fontSize: 12, color: '#475569', fontFamily: 'monospace' }}>
            {viewOrderId}
          </div>
        )}
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {tab === 'dashboard' && (
          <FulfillmentDashboard
            onNavigate={(dest) => {
              if (dest === 'fulfillment-cod') setTab('cod');
              if (dest === 'fulfillment-plans') setTab('orders');
            }}
          />
        )}
        {tab === 'orders' && (
          <FulfillmentOrders onViewOrder={goToOrder} />
        )}
        {tab === 'cod' && (
          <FulfillmentCOD onViewOrder={goToOrder} />
        )}
        {tab === 'detail' && viewOrderId && (
          <FulfillmentOrderDetailWrapper orderId={viewOrderId} />
        )}
      </div>
    </div>
  );
}

/**
 * Wrapper that injects orderId as a URL param substitute.
 * FulfillmentOrderDetail reads from useParams(), so we mock it here
 * by rendering it inside a mini context.
 */
import { MemoryRouter, Route, Routes } from 'react-router-dom';

function FulfillmentOrderDetailWrapper({ orderId }) {
  return (
    <MemoryRouter initialEntries={[`/order/${orderId}`]}>
      <Routes>
        <Route path="/order/:orderId" element={<FulfillmentOrderDetail />} />
      </Routes>
    </MemoryRouter>
  );
}
