import React, { useState, useEffect, useRef } from 'react';
import { X, Sparkles, Send, Package, Truck, ArrowRight, Loader2, Bot } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { shipmentService } from '../../services/shipment.service';
import { portalService } from '../../services/portal.service';

const QUICK_PROMPTS = [
  'Show today\'s shipment summary',
  'Check pending & awaiting orders',
  'Courier performance overview',
  'Check COD collection status',
];

const AIAssistantDrawer = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hi! I\'m the Shri Ram Clothings Logistics Assistant. Ask me about shipment stats, order tracking (enter an order ID or AWB), pending dispatches, or courier performance.',
    },
  ]);
  const endRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    }
  }, [messages, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const addReply = (text, links = []) => {
    setMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random()}`, role: 'assistant', text, links },
    ]);
  };

  const handleQuery = async (queryText) => {
    const q = queryText.trim();
    if (!q || loading) return;

    setMessages((prev) => [...prev, { id: `${Date.now()}-u`, role: 'user', text: q }]);
    setInput('');
    setLoading(true);

    try {
      const lower = q.toLowerCase();

      // Check if query looks like a specific lookup (order / shipment / tracking)
      if (
        lower.includes('nor') ||
        lower.includes('nrn') ||
        lower.includes('shp') ||
        lower.includes('track') ||
        /\d{4,}/.test(lower)
      ) {
        const cleanTerm = q.replace(/^(track|find|search|check|order|shipment)\s+/i, '').trim();
        const { data } = await portalService.search(cleanTerm || q);
        const orders = data?.data?.orders || [];
        const shipments = data?.data?.shipments || [];

        if (orders.length > 0 || shipments.length > 0) {
          const links = [
            ...orders.slice(0, 3).map((o) => ({
              label: `Order ${o.order_id} • ${o.full_name} (${o.status})`,
              to: `/orders/${o.id}`,
              type: 'order',
            })),
            ...shipments.slice(0, 3).map((s) => ({
              label: `Shipment ${s.shipment_id} • ${s.status}${s.tracking_number ? ` (${s.tracking_number})` : ''}`,
              to: `/shipments/${s.id}`,
              type: 'shipment',
            })),
          ];
          addReply(`Found ${orders.length} order(s) and ${shipments.length} shipment(s) matching "${cleanTerm || q}":`, links);
          return;
        }
      }

      // Fetch live dashboard stats to answer operational questions accurately
      const { data, error } = await shipmentService.getDashboardStats({ dateRange: 'last_30_days' });
      if (error || !data?.data) {
        addReply('I could not fetch live stats right now. You can use the top search bar (Ctrl + K) to look up any Order ID or AWB directly.');
        return;
      }

      const stats = data.data;
      const s = stats.shipments || {};
      const o = stats.orders || {};
      const f = stats.financial || {};
      const op = stats.operational || {};

      if (lower.includes('courier')) {
        const couriers = stats.courier_performance || [];
        if (couriers.length === 0) {
          addReply('No courier performance records were found for the last 30 days.', [
            { label: 'Open Courier Partners', to: '/couriers', type: 'shipment' },
          ]);
        } else {
          const summary = couriers
            .slice(0, 5)
            .map((c) => `• ${c.courier_name || 'Manual'}: ${c.delivered}/${c.total_shipments} delivered (${c.failed || 0} failed)`)
            .join('\n');
          addReply(`Courier performance (last 30 days):\n${summary}`, [
            { label: 'View Detailed Courier Reports', to: '/reports', type: 'shipment' },
          ]);
        }
      } else if (lower.includes('cod') || lower.includes('money') || lower.includes('cash') || lower.includes('finance')) {
        addReply(
          `COD & Financial overview (last 30 days):\n• COD Collected: ₹${(f.cod_collected || 0).toLocaleString('en-IN')}\n• COD Pending: ₹${(f.cod_pending || 0).toLocaleString('en-IN')}\n• Total Shipping Cost: ₹${(f.total_shipping_cost || 0).toLocaleString('en-IN')}`,
          [{ label: 'Open COD Reconciliation Report', to: '/reports', type: 'order' }]
        );
      } else if (lower.includes('pending') || lower.includes('awaiting') || lower.includes('dispatch')) {
        addReply(
          `Current pending queue:\n• Awaiting Shipment: ${o.awaiting_shipment || 0} orders\n• Pending Packing/Processing: ${s.pending || 0} shipments\n• Delayed Shipments: ${op.delayed_shipments || 0}`,
          [
            { label: 'Open Warehouse & Packing', to: '/warehouse', type: 'shipment' },
            { label: 'Open Pending Shipments', to: '/shipments?status=pending', type: 'shipment' },
          ]
        );
      } else {
        addReply(
          `Live Shipment Summary (last 30 days):\n• Total Shipments: ${s.total || 0}\n• In Transit: ${s.in_transit || 0}\n• Delivered: ${s.delivered || 0}\n• Pending: ${s.pending || 0}\n• Delivery Failed: ${s.delivery_failed || 0}\n• Success Rate: ${(op.delivery_success_rate || 0).toFixed(1)}%`,
          [
            { label: 'View All Shipments', to: '/shipments', type: 'shipment' },
            { label: 'Create New Shipment', to: '/shipments/create', type: 'order' },
          ]
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <div className="relative z-10 w-full max-w-md bg-white h-full shadow-2xl border-l border-gray-200 flex flex-col animate-slideIn">
        {/* Header */}
        <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between bg-[#121316] text-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <h3 className="font-semibold text-white text-sm">Shri Ram Logistics AI</h3>
              <p className="text-[11px] text-zinc-400">Live logistics & shipment lookup</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close AI assistant"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick prompts */}
        <div className="px-4 py-3 bg-gray-50 border-b border-gray-200/80 flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => handleQuery(p)}
              className="text-xs px-2.5 py-1 rounded-full bg-white border border-gray-200 text-zinc-700 hover:border-zinc-900 hover:text-zinc-950 transition-colors"
            >
              {p}
            </button>
          ))}
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line ${
                  m.role === 'user'
                    ? 'bg-zinc-900 text-white rounded-br-sm'
                    : 'bg-gray-100 text-zinc-800 rounded-bl-sm'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-500 mb-1">
                    <Bot className="w-3.5 h-3.5" /> Logistics Assistant
                  </div>
                )}
                <p>{m.text}</p>
                {m.links?.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {m.links.map((link) => (
                      <button
                        key={link.to + link.label}
                        type="button"
                        onClick={() => {
                          navigate(link.to);
                          onClose();
                        }}
                        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-gray-200 hover:border-zinc-900 text-left text-xs font-medium text-zinc-800 transition-colors"
                      >
                        <span className="flex items-center gap-2 truncate">
                          {link.type === 'order' ? (
                            <Package className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0" />
                          ) : (
                            <Truck className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0" />
                          )}
                          <span className="truncate">{link.label}</span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-zinc-400 flex-shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-gray-100 rounded-2xl px-4 py-3 text-xs text-zinc-500 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Checking portal data...
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleQuery(input);
          }}
          className="p-4 border-t border-gray-200 bg-white flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about shipments or paste Order / AWB..."
            className="form-input flex-1"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="btn btn-primary px-3.5"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};

export default AIAssistantDrawer;
