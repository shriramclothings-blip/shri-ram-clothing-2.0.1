import React, { useState, useEffect } from 'react';
import {
  Boxes,
  RefreshCw,
  Plus,
  Minus,
  AlertTriangle,
  Truck,
  Lock,
  Unlock,
  Check,
  ShoppingBag,
  ArrowRightLeft,
} from 'lucide-react';
import { api, formatINR } from '../services/api';

export default function InventoryControlView({ user, products, notify, onStockUpdated }) {
  const [tab, setTab] = useState('stock');
  const [dash, setDash] = useState(null);
  const [meta, setMeta] = useState({ stores: [], warehouses: [], suppliers: [] });
  const [purchases, setPurchases] = useState([]);
  const [loading, setLoading] = useState(true);

  // Quick Stock Adjustment Modal
  const [adjustModal, setAdjustModal] = useState(null);
  const [adjAction, setAdjAction] = useState('add');
  const [adjQty, setAdjQty] = useState('1');
  const [adjThresh, setAdjThresh] = useState('5');
  const [adjReason, setAdjReason] = useState('');
  const [adjStoreId, setAdjStoreId] = useState('');

  // Transfer Form
  const [transferForm, setTransferForm] = useState({
    from_warehouse_id: '',
    from_store_id: '',
    to_store_id: '',
    to_warehouse_id: '',
    variant_id: '',
    quantity: '1',
    notes: '',
    complete_immediately: true,
  });

  // Reservation Form
  const [resForm, setResForm] = useState({ variant_id: '', quantity: '1', store_id: '', reference_id: '', notes: '' });

  const perms = user?.permissions || [];
  const isAdmin = ['super_admin', 'admin', 'store_admin', 'store_manager', 'inventory_manager'].includes(String(user?.role || '').toLowerCase());
  const canAdjust = isAdmin || perms.includes('pos.stock_adjust') || perms.includes('erp.manage_inventory');
  const canTransfer = isAdmin || perms.includes('pos.stock_transfer') || perms.includes('erp.manage_inventory');

  const allVariants = [];
  for (const p of products || []) {
    for (const v of p.variants || []) {
      allVariants.push({ product: p, variant: v });
    }
  }

  const loadAll = async () => {
    setLoading(true);
    try {
      const [dRes, mRes, poRes] = await Promise.all([
        api.get('/pos/enterprise/inventory/dashboard'),
        api.get('/pos/enterprise/meta'),
        api.get('/erp/purchases').catch(() => ({ data: { purchases: [] } })),
      ]);
      setDash(dRes.data);
      setMeta(mRes.data || {});
      setPurchases(poRes.data?.purchases || poRes.data || []);
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Failed to load central inventory dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleApplyAdjustment = async (e) => {
    e.preventDefault();
    try {
      await api.post('/pos/enterprise/inventory/adjust', {
        variant_id: adjustModal.variant.id,
        action_type: adjAction,
        quantity: Number(adjQty || 0),
        low_stock_threshold: Number(adjThresh || 5),
        reason: adjReason,
        store_id: adjStoreId || null,
      });
      notify('success', `Central stock updated for ${adjustModal.product.title} (${adjustModal.variant.size}).`);
      setAdjustModal(null);
      setAdjReason('');
      loadAll();
      onStockUpdated && onStockUpdated();
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Stock adjustment failed');
    }
  };

  const handleCreateTransfer = async (e) => {
    e.preventDefault();
    try {
      await api.post('/pos/enterprise/inventory/transfers', {
        ...transferForm,
        variant_id: Number(transferForm.variant_id),
        quantity: Number(transferForm.quantity),
        from_warehouse_id: transferForm.from_warehouse_id || null,
        from_store_id: transferForm.from_store_id || null,
        to_store_id: transferForm.to_store_id || null,
        to_warehouse_id: transferForm.to_warehouse_id || null,
      });
      notify('success', 'Stock transfer recorded across central locations.');
      setTransferForm({ ...transferForm, variant_id: '', quantity: '1', notes: '' });
      loadAll();
      onStockUpdated && onStockUpdated();
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Transfer failed');
    }
  };

  const handleCreateReservation = async (e) => {
    e.preventDefault();
    try {
      await api.post('/pos/enterprise/inventory/reservations', {
        ...resForm,
        variant_id: Number(resForm.variant_id),
        quantity: Number(resForm.quantity),
        store_id: resForm.store_id || null,
      });
      notify('success', 'Stock reserved cleanly.');
      setResForm({ variant_id: '', quantity: '1', store_id: '', reference_id: '', notes: '' });
      loadAll();
      onStockUpdated && onStockUpdated();
    } catch (err) {
      notify('error', err?.response?.data?.message || 'Reservation failed');
    }
  };

  const ov = dash?.overview || {};

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Inventory KPI Dashboard */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(8, minmax(0, 1fr))', gap: 8 }}>
        <InvKpi label="Products" value={ov.total_products ?? 0} />
        <InvKpi label="Variants" value={ov.total_variants ?? 0} />
        <InvKpi label="Available" value={ov.total_available_stock ?? 0} color="#16A34A" />
        <InvKpi label="Reserved" value={ov.reserved_stock ?? 0} color="#2563EB" />
        <InvKpi label="Damaged" value={ov.damaged_stock ?? 0} color="#DC2626" />
        <InvKpi label="Low Stock" value={ov.low_stock_variants ?? 0} color="#D97706" />
        <InvKpi label="Out of Stock" value={ov.out_of_stock_variants ?? 0} color="#DC2626" />
        <InvKpi label="Retail Valuation" value={formatINR(ov.inventory_valuation_retail ?? 0)} />
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="card" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            ['stock', 'Live Variant Stock & Adjust'],
            ['alerts', `Low Stock Alerts (${dash?.low_stock_alerts?.length || 0})`],
            ['transfers', `Store/WH Transfers (${ov.pending_transfers || 0} Pending)`],
            ['reservations', `Reservations (${dash?.reservations?.length || 0})`],
            ['purchases', 'Purchase Orders & Suppliers'],
            ['movements', 'Movement History'],
          ].map(([k, lbl]) => (
            <button
              key={k}
              className={tab === k ? 'btn btn-navy' : 'btn btn-outline'}
              style={{ fontSize: 12, padding: '6px 12px' }}
              onClick={() => setTab(k)}
            >
              {lbl}
            </button>
          ))}
        </div>
        <button className="btn btn-outline" onClick={loadAll}><RefreshCw size={14} /></button>
      </div>

      {/* TAB: LIVE VARIANT STOCK & ADJUST */}
      {tab === 'stock' && (
        <div className="card" style={{ padding: 14 }}>
          <div className="table-wrap">
            <table className="pos-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Colour / Size</th>
                  <th>Product ID / SKU / Barcode</th>
                  <th style={{ textAlign: 'right' }}>Available</th>
                  <th style={{ textAlign: 'right' }}>Reserved</th>
                  <th style={{ textAlign: 'right' }}>Damaged</th>
                  <th style={{ textAlign: 'right' }}>Threshold</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {allVariants.map(({ product, variant }) => {
                  const st = Number(variant.stock || 0);
                  const th = Number(variant.low_stock_threshold ?? 5);
                  return (
                    <tr key={variant.id}>
                      <td><strong>{product.title}</strong></td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          {variant.color && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                              <span style={{ width: 9, height: 9, borderRadius: '50%', background: variant.color_hex || '#6B7280', border: '1px solid rgba(0,0,0,0.2)' }} />
                              {variant.color}
                            </span>
                          )}
                          <span className="badge badge-slate">{variant.size}</span>
                        </div>
                      </td>
                      <td style={{ fontSize: 11.5 }}>
                        {product.product_code && (
                          <code
                            onClick={() => { navigator.clipboard?.writeText(product.product_code); notify?.('success', `Copied Product ID ${product.product_code}`); }}
                            title="Click to copy 6-char Product ID"
                            style={{ fontWeight: 800, letterSpacing: '0.05em', background: '#0F172A', color: '#FFFFFF', padding: '1px 6px', borderRadius: 4, marginRight: 6, cursor: 'pointer' }}
                          >
                            {product.product_code}
                          </code>
                        )}
                        {variant.sku || '-'} · {variant.barcode || '-'}
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 800, color: st <= 0 ? '#DC2626' : st <= th ? '#D97706' : '#16A34A' }}>{st}</td>
                      <td style={{ textAlign: 'right' }}>{variant.reserved_stock || 0}</td>
                      <td style={{ textAlign: 'right', color: '#DC2626' }}>{variant.damaged_stock || 0}</td>
                      <td style={{ textAlign: 'right' }}>{th}</td>
                      <td style={{ textAlign: 'right' }}>
                        {canAdjust && (
                          <button
                            className="btn btn-navy"
                            style={{ padding: '4px 10px', fontSize: 11.5 }}
                            onClick={() => {
                              setAdjustModal({ product, variant });
                              setAdjAction('add');
                              setAdjQty('5');
                              setAdjThresh(String(th));
                            }}
                          >
                            Adjust / Alert Limit
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: LOW STOCK ALERTS */}
      {tab === 'alerts' && (
        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Low & Out-of-Stock Threshold Alerts</h3>
          <table className="pos-table">
            <thead><tr><th>Product</th><th>Colour / Size</th><th>Product ID / SKU</th><th>Available Stock</th><th>Threshold</th><th>Quick Restock</th></tr></thead>
            <tbody>
              {(dash?.low_stock_alerts || []).map((a) => (
                <tr key={a.variant_id}>
                  <td><strong>{a.title}</strong></td>
                  <td>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      {a.color && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 600 }}>
                          <span style={{ width: 9, height: 9, borderRadius: '50%', background: a.color_hex || '#6B7280', border: '1px solid rgba(0,0,0,0.2)' }} />
                          {a.color}
                        </span>
                      )}
                      <span className="badge badge-red">{a.size}</span>
                    </div>
                  </td>
                  <td>
                    {a.product_code && (
                      <code style={{ fontWeight: 800, fontSize: 11, background: '#0F172A', color: '#FFFFFF', padding: '1px 5px', borderRadius: 4, marginRight: 6 }}>
                        {a.product_code}
                      </code>
                    )}
                    {a.sku || '-'}
                  </td>
                  <td style={{ fontWeight: 800, color: '#DC2626' }}>{a.stock}</td>
                  <td>{a.low_stock_threshold}</td>
                  <td>
                    {canAdjust && (
                      <button
                        className="btn btn-green"
                        style={{ padding: '4px 10px', fontSize: 11.5 }}
                        onClick={() => {
                          setAdjustModal({ product: { title: a.title }, variant: { id: a.variant_id, size: a.size, stock: a.stock } });
                          setAdjAction('add');
                          setAdjQty('10');
                          setAdjThresh(String(a.low_stock_threshold));
                        }}
                      >
                        + Add Stock
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {!(dash?.low_stock_alerts || []).length && (
                <tr><td colSpan={6} style={{ textAlign: 'center', padding: 20 }}>All variants are above configured minimum stock thresholds.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB: STORE & WAREHOUSE TRANSFERS */}
      {tab === 'transfers' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 12 }}>
          <div className="card" style={{ padding: 14 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}><ArrowRightLeft size={14} /> Transfer Stock Across Locations</h3>
            <form onSubmit={handleCreateTransfer} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <select className="select" required value={transferForm.variant_id} onChange={(e) => setTransferForm({ ...transferForm, variant_id: e.target.value })}>
                <option value="">Select Product Variant *</option>
                {allVariants.map(({ product, variant }) => (
                  <option key={variant.id} value={variant.id}>{product.title} — Size {variant.size} (Avail: {variant.stock})</option>
                ))}
              </select>
              <select className="select" value={transferForm.from_warehouse_id} onChange={(e) => setTransferForm({ ...transferForm, from_warehouse_id: e.target.value })}>
                <option value="">From Warehouse (Optional)</option>
                {(meta.warehouses || []).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
              <select className="select" value={transferForm.from_store_id} onChange={(e) => setTransferForm({ ...transferForm, from_store_id: e.target.value })}>
                <option value="">Or From Store</option>
                {(meta.stores || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select className="select" required value={transferForm.to_store_id} onChange={(e) => setTransferForm({ ...transferForm, to_store_id: e.target.value })}>
                <option value="">To Destination Store *</option>
                {(meta.stores || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input type="number" min="1" className="input" required placeholder="Quantity" value={transferForm.quantity} onChange={(e) => setTransferForm({ ...transferForm, quantity: e.target.value })} />
              <input className="input" placeholder="Transfer Notes / Slip #" value={transferForm.notes} onChange={(e) => setTransferForm({ ...transferForm, notes: e.target.value })} />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                <input type="checkbox" checked={transferForm.complete_immediately} onChange={(e) => setTransferForm({ ...transferForm, complete_immediately: e.target.checked })} />
                Complete & update store balances immediately
              </label>
              <button type="submit" disabled={!canTransfer} className="btn btn-navy">Execute Stock Transfer</button>
            </form>
          </div>

          <div className="card" style={{ padding: 14 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Transfer Ledger</h3>
            <table className="pos-table">
              <thead><tr><th>Transfer #</th><th>Product / Size</th><th>Route</th><th>Qty</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {(dash?.transfers || []).map((t) => (
                  <tr key={t.id}>
                    <td><strong>{t.transfer_no}</strong></td>
                    <td>{t.product_title} ({t.size})</td>
                    <td style={{ fontSize: 12 }}>{t.from_warehouse_name || t.from_store_name || 'Central'} → {t.to_store_name || t.to_warehouse_name}</td>
                    <td><strong>{t.quantity}</strong></td>
                    <td><span className={`badge ${t.status === 'completed' ? 'badge-green' : 'badge-amber'}`}>{t.status}</span></td>
                    <td>
                      {t.status !== 'completed' && canTransfer && (
                        <button
                          className="btn btn-green"
                          style={{ padding: '4px 8px', fontSize: 11 }}
                          onClick={async () => {
                            await api.post(`/pos/enterprise/inventory/transfers/${t.id}/complete`);
                            notify('success', `Transfer ${t.transfer_no} completed.`);
                            loadAll();
                          }}
                        >
                          Receive
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: RESERVATIONS */}
      {tab === 'reservations' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: 12 }}>
          <div className="card" style={{ padding: 14 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}><Lock size={14} /> Reserve Variant Stock</h3>
            <form onSubmit={handleCreateReservation} style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
              <select className="select" required value={resForm.variant_id} onChange={(e) => setResForm({ ...resForm, variant_id: e.target.value })}>
                <option value="">Select Variant *</option>
                {allVariants.map(({ product, variant }) => (
                  <option key={variant.id} value={variant.id}>{product.title} ({variant.size}) — Avail: {variant.stock}</option>
                ))}
              </select>
              <input type="number" min="1" className="input" required placeholder="Reserve Qty" value={resForm.quantity} onChange={(e) => setResForm({ ...resForm, quantity: e.target.value })} />
              <input className="input" placeholder="Reference / Customer Hold Name" value={resForm.reference_id} onChange={(e) => setResForm({ ...resForm, reference_id: e.target.value })} />
              <button type="submit" className="btn btn-navy">Reserve Stock</button>
            </form>
          </div>

          <div className="card" style={{ padding: 14 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Active Stock Reservations</h3>
            <table className="pos-table">
              <thead><tr><th>Ref</th><th>Product / Size</th><th>Qty</th><th>Date</th><th>Action</th></tr></thead>
              <tbody>
                {(dash?.reservations || []).map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.reference_id}</strong></td>
                    <td>{r.product_title} ({r.size})</td>
                    <td>{r.quantity}</td>
                    <td>{new Date(r.created_at).toLocaleString('en-IN')}</td>
                    <td>
                      <button
                        className="btn btn-outline"
                        style={{ padding: '4px 9px', fontSize: 11.5 }}
                        onClick={async () => {
                          await api.post(`/pos/enterprise/inventory/reservations/${r.id}/release`);
                          notify('success', 'Reservation released back to available stock.');
                          loadAll();
                          onStockUpdated && onStockUpdated();
                        }}
                      >
                        <Unlock size={12} /> Release
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: PURCHASES & SUPPLIERS */}
      {tab === 'purchases' && (
        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Purchase Orders & Suppliers</h3>
          <table className="pos-table">
            <thead><tr><th>PO Number</th><th>Supplier</th><th>Status</th><th style={{ textAlign: 'right' }}>Total Amount</th><th>Created</th></tr></thead>
            <tbody>
              {(Array.isArray(purchases) ? purchases : []).map((po) => (
                <tr key={po.id}>
                  <td><strong>{po.po_number || `PO-${po.id}`}</strong></td>
                  <td>{po.supplier_name || `Supplier #${po.supplier_id}`}</td>
                  <td><span className="badge badge-blue">{po.status}</span></td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(po.total_amount)}</td>
                  <td>{new Date(po.created_at).toLocaleDateString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB: MOVEMENT LEDGER */}
      {tab === 'movements' && (
        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Immutable Central Inventory Movement Ledger</h3>
          <table className="pos-table">
            <thead><tr><th>Product / Size</th><th>Change</th><th>Before → After</th><th>Reason</th><th>Actor</th><th>Time</th></tr></thead>
            <tbody>
              {(dash?.movements || []).map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.product_title || `Prod #${m.product_id}`}</strong> ({m.size})</td>
                  <td>
                    <span className={`badge ${Number(m.change_qty) >= 0 ? 'badge-green' : 'badge-red'}`}>
                      {Number(m.change_qty) >= 0 ? `+${m.change_qty}` : m.change_qty}
                    </span>
                  </td>
                  <td>{m.stock_before} → <strong>{m.stock_after}</strong></td>
                  <td>{m.reason} ({m.reference_type})</td>
                  <td>{m.actor_name || 'System'}</td>
                  <td style={{ fontSize: 11.5 }}>{new Date(m.created_at).toLocaleString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ADJUSTMENT MODAL */}
      {adjustModal && (
        <div className="modal-backdrop" onClick={() => setAdjustModal(null)}>
          <div className="modal-panel" style={{ width: 440, padding: 20 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ fontSize: 16, fontWeight: 800, marginBottom: 8 }}>
              Adjust Stock: {adjustModal.product.title} ({adjustModal.variant.size})
            </h3>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>Current Available Stock: <strong>{adjustModal.variant.stock}</strong></div>
            <form onSubmit={handleApplyAdjustment} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <select className="select" value={adjAction} onChange={(e) => setAdjAction(e.target.value)}>
                <option value="add">Add New Stock (+)</option>
                <option value="reduce">Reduce Stock (-)</option>
                <option value="damaged">Mark Damaged / Defective (-)</option>
                <option value="return">Record Returned Saleable (+)</option>
                <option value="set_threshold">Configure Low-Stock Alert Threshold</option>
              </select>
              {adjAction === 'set_threshold' ? (
                <input type="number" min="0" className="input" placeholder="Minimum Stock Threshold" value={adjThresh} onChange={(e) => setAdjThresh(e.target.value)} />
              ) : (
                <input type="number" min="1" className="input" required placeholder="Quantity" value={adjQty} onChange={(e) => setAdjQty(e.target.value)} />
              )}
              <select className="select" value={adjStoreId} onChange={(e) => setAdjStoreId(e.target.value)}>
                <option value="">Central Catalog Only (No Store Override)</option>
                {(meta.stores || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <input className="input" placeholder="Recorded Reason (required for audit trail)..." required={adjAction !== 'set_threshold'} value={adjReason} onChange={(e) => setAdjReason(e.target.value)} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-outline" onClick={() => setAdjustModal(null)}>Cancel</button>
                <button type="submit" className="btn btn-navy">Apply Central Update</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function InvKpi({ label, value, color = 'var(--text-primary)' }) {
  return (
    <div className="card" style={{ padding: '10px 10px' }}>
      <div style={{ fontSize: 10.5, color: 'var(--text-muted)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: 800, color, marginTop: 2 }}>{value}</div>
    </div>
  );
}
