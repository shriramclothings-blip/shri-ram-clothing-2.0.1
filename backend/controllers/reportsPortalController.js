// ═══════════════════════════════════════════════════════════════════════════════
// REPORTS PORTAL CONTROLLER
// ═══════════════════════════════════════════════════════════════════════════════

const { pool } = require('../config/db');

// Convert named range to date params
function rangeToDates(range) {
  const now = new Date();
  const today = now.toISOString().split('T')[0];
  switch (range) {
    case 'today':     return [today, today];
    case 'yesterday': { const d = new Date(now - 86400000).toISOString().split('T')[0]; return [d, d]; }
    case 'last_7_days': { const d = new Date(now - 7*86400000).toISOString().split('T')[0]; return [d, today]; }
    case 'this_month': return [`${today.slice(0,7)}-01`, today];
    case 'last_month': {
      const y = now.getMonth() === 0 ? now.getFullYear()-1 : now.getFullYear();
      const m = now.getMonth() === 0 ? 12 : now.getMonth();
      const last = new Date(y, m, 0).getDate();
      const mp = String(m).padStart(2,'0');
      return [`${y}-${mp}-01`, `${y}-${mp}-${last}`];
    }
    default: { const d = new Date(now - 30*86400000).toISOString().split('T')[0]; return [d, today]; }
  }
}

const getShipmentReport = async (req, res) => {
  try {
    const [from, to] = rangeToDates(req.query.range);

    const summary = await pool.query(`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status='delivered')::int AS delivered,
        COUNT(*) FILTER (WHERE status IN('rto_initiated','rto_in_transit','rto_delivered'))::int AS rto,
        COUNT(*) FILTER (WHERE status='delivery_failed')::int AS failed,
        COUNT(*) FILTER (WHERE status='cancelled')::int AS cancelled,
        SUM(shipping_charges) AS shipping_charges
      FROM src_shipments WHERE is_archived=FALSE AND DATE(created_at) BETWEEN $1 AND $2
    `, [from, to]);

    const daily = await pool.query(`
      SELECT DATE(created_at) AS date,
        COUNT(*)::int AS shipments,
        COUNT(*) FILTER (WHERE status='delivered')::int AS delivered
      FROM src_shipments WHERE is_archived=FALSE AND DATE(created_at) BETWEEN $1 AND $2
      GROUP BY DATE(created_at) ORDER BY date DESC
    `, [from, to]);

    res.json({ success: true, data: { summary: summary.rows[0], daily: daily.rows } });
  } catch (error) {
    console.error('Shipment report error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch shipment report', error: error.message });
  }
};

const getCourierPerformanceReport = async (req, res) => {
  try {
    const [from, to] = rangeToDates(req.query.range);

    const result = await pool.query(`
      SELECT
        COALESCE(cp.name,'Manual') AS courier,
        COUNT(s.id)::int AS total_shipments,
        COUNT(*) FILTER (WHERE s.status='delivered')::int AS delivered,
        COUNT(*) FILTER (WHERE s.status='delivery_failed')::int AS failed,
        COUNT(*) FILTER (WHERE s.status IN('rto_initiated','rto_in_transit','rto_delivered'))::int AS rto,
        ROUND(AVG(CASE WHEN s.delivered_at IS NOT NULL AND s.shipped_at IS NOT NULL
          THEN EXTRACT(EPOCH FROM (s.delivered_at - s.shipped_at))/86400 END)::numeric,1) AS avg_delivery_days,
        ROUND((COUNT(*) FILTER (WHERE s.status='delivered')::decimal /
          NULLIF(COUNT(*) FILTER (WHERE s.status NOT IN ('pending','processing','cancelled')),0)*100)::numeric,1) AS success_rate,
        SUM(s.shipping_charges) AS total_charges
      FROM src_courier_partners cp
      LEFT JOIN src_shipments s ON cp.id = s.courier_partner_id
        AND s.is_archived=FALSE AND DATE(s.created_at) BETWEEN $1 AND $2
      WHERE cp.is_active=TRUE
      GROUP BY cp.name ORDER BY total_shipments DESC
    `, [from, to]);

    res.json({ success: true, data: { performance: result.rows } });
  } catch (error) {
    console.error('Courier performance error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch courier performance', error: error.message });
  }
};

const getCODReport = async (req, res) => {
  try {
    const [from, to] = rangeToDates(req.query.range);

    const totals = await pool.query(`
      SELECT
        COUNT(*)::int AS cod_shipments,
        SUM(cod_amount) AS total_cod,
        SUM(CASE WHEN status='delivered' THEN cod_amount ELSE 0 END) AS collected,
        SUM(CASE WHEN status NOT IN ('delivered','cancelled') THEN cod_amount ELSE 0 END) AS pending
      FROM src_shipments
      WHERE is_archived=FALSE AND payment_method='cod' AND DATE(created_at) BETWEEN $1 AND $2
    `, [from, to]);

    const shipments = await pool.query(`
      SELECT s.shipment_id, o.order_id, o.full_name AS customer, cp.name AS courier,
        s.cod_amount, s.status,
        CASE WHEN s.status='delivered' THEN 'collected'
             WHEN s.status='cancelled' THEN 'returned'
             ELSE 'pending' END AS remittance_status
      FROM src_shipments s
      LEFT JOIN src_orders o ON s.order_id = o.id
      LEFT JOIN src_courier_partners cp ON s.courier_partner_id = cp.id
      WHERE s.is_archived=FALSE AND s.payment_method='cod' AND DATE(s.created_at) BETWEEN $1 AND $2
      ORDER BY s.created_at DESC LIMIT 100
    `, [from, to]);

    res.json({ success: true, data: { totals: totals.rows[0], shipments: shipments.rows } });
  } catch (error) {
    console.error('COD report error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch COD report', error: error.message });
  }
};

const exportCSV = async (req, res) => {
  try {
    const { type = 'shipments' } = req.query;
    const [from, to] = rangeToDates(req.query.range);

    let query = '';
    let filename = `${type}_${Date.now()}.csv`;

    if (type === 'shipments') {
      query = `SELECT s.shipment_id, s.created_at, o.order_id, o.full_name AS customer_name,
        o.mobile, o.city, o.state, o.pincode, s.status, s.payment_method, s.cod_amount,
        s.weight, s.tracking_number, cp.name AS courier_name, s.shipped_at, s.delivered_at
        FROM src_shipments s
        LEFT JOIN src_orders o ON s.order_id = o.id
        LEFT JOIN src_courier_partners cp ON s.courier_partner_id = cp.id
        WHERE s.is_archived=FALSE AND DATE(s.created_at) BETWEEN '${from}' AND '${to}'
        ORDER BY s.created_at DESC`;
    } else if (type === 'cod') {
      query = `SELECT s.shipment_id, s.created_at, o.order_id, o.full_name AS customer_name,
        o.mobile, s.cod_amount, s.status, cp.name AS courier_name
        FROM src_shipments s
        LEFT JOIN src_orders o ON s.order_id = o.id
        LEFT JOIN src_courier_partners cp ON s.courier_partner_id = cp.id
        WHERE s.is_archived=FALSE AND s.payment_method='cod' AND DATE(s.created_at) BETWEEN '${from}' AND '${to}'
        ORDER BY s.created_at DESC`;
    }

    const result = await pool.query(query);
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'No data to export' });

    const headers = Object.keys(result.rows[0]);
    const csv = [headers.join(','), ...result.rows.map(row =>
      headers.map(h => {
        const v = row[h];
        if (v == null) return '';
        const s = String(v).replace(/"/g, '""');
        return s.includes(',') ? `"${s}"` : s;
      }).join(',')
    )].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  } catch (error) {
    console.error('Export error:', error);
    res.status(500).json({ success: false, message: 'Export failed', error: error.message });
  }
};

const globalSearch = async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || q.length < 2) return res.status(400).json({ success: false, message: 'Query must be at least 2 characters' });
    const like = `%${q}%`;

    const [shipmentsRes, ordersRes, returnsRes] = await Promise.all([
      pool.query(`SELECT s.id, s.shipment_id, o.order_id, o.full_name, s.status, s.created_at
        FROM src_shipments s LEFT JOIN src_orders o ON s.order_id = o.id
        WHERE s.shipment_id ILIKE $1 OR s.tracking_number ILIKE $1 OR o.order_id ILIKE $1 OR o.full_name ILIKE $1 OR o.mobile ILIKE $1
        LIMIT 8`, [like]),
      pool.query(`SELECT id, order_id, full_name, mobile, status, total, created_at
        FROM src_orders WHERE order_id ILIKE $1 OR full_name ILIKE $1 OR mobile ILIKE $1 OR email ILIKE $1
        LIMIT 8`, [like]),
      pool.query(`SELECT rs.id, rs.return_shipment_id, o.full_name AS customer_name, rs.status, rs.created_at
        FROM src_return_shipments rs
        LEFT JOIN src_shipments s ON rs.original_shipment_id = s.id
        LEFT JOIN src_orders o ON s.order_id = o.id
        WHERE rs.return_shipment_id ILIKE $1 OR s.shipment_id ILIKE $1
        LIMIT 5`, [like]),
    ]);

    res.json({
      success: true,
      data: {
        shipments: shipmentsRes.rows,
        orders: ordersRes.rows,
        returns: returnsRes.rows,
        total: shipmentsRes.rows.length + ordersRes.rows.length + returnsRes.rows.length,
      },
    });
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({ success: false, message: 'Search failed', error: error.message });
  }
};

module.exports = { getShipmentReport, getCourierPerformanceReport, getCODReport, exportCSV, globalSearch };
