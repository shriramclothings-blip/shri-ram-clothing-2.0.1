// ═══════════════════════════════════════════════════════════════════════════════
// SHIPMENT PORTAL CONTROLLER - Core Shipment Management APIs
// ═══════════════════════════════════════════════════════════════════════════════

const { pool } = require('../config/db');
const {
  sendShipmentCreated,
  sendShipmentDelivered,
  sendOutForDelivery,
  sendDeliveryFailed,
  sendRTOInitiated,
  sendShipmentCancelled,
} = require('../services/shipmentMailService');

// ─── Dashboard Statistics ──────────────────────────────────────────────────────
const getDashboardStats = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    
    // Build date filter
    let dateFilter = '';
    const params = [];
    
    if (startDate && endDate) {
      dateFilter = 'AND s.created_at BETWEEN $1 AND $2';
      params.push(startDate, endDate);
    }

    // Get shipment statistics
    const statsQuery = `
      SELECT
        COUNT(*) as total_shipments,
        COUNT(*) FILTER (WHERE s.status = 'pending') as pending_shipments,
        COUNT(*) FILTER (WHERE s.status = 'processing') as processing_shipments,
        COUNT(*) FILTER (WHERE s.status = 'ready_for_dispatch') as ready_for_dispatch,
        COUNT(*) FILTER (WHERE s.status = 'in_transit') as in_transit,
        COUNT(*) FILTER (WHERE s.status = 'out_for_delivery') as out_for_delivery,
        COUNT(*) FILTER (WHERE s.status = 'delivered') as delivered,
        COUNT(*) FILTER (WHERE s.status = 'delivery_failed') as delivery_failed,
        COUNT(*) FILTER (WHERE s.shipment_type = 'return') as returns,
        COUNT(*) FILTER (WHERE s.status = 'cancelled') as cancelled,
        SUM(CASE WHEN s.status = 'delivered' THEN s.cod_amount ELSE 0 END) as cod_collected,
        SUM(CASE WHEN s.status NOT IN ('delivered', 'cancelled') AND s.payment_method = 'cod' THEN s.cod_amount ELSE 0 END) as cod_pending,
        SUM(s.shipping_charges) as total_shipping_cost,
        AVG(CASE WHEN s.delivered_at IS NOT NULL AND s.created_at IS NOT NULL 
            THEN EXTRACT(EPOCH FROM (s.delivered_at - s.created_at))/86400 
            ELSE NULL END) as avg_delivery_days
      FROM src_shipments s
      WHERE s.is_archived = FALSE ${dateFilter}
    `;

    const statsResult = await pool.query(statsQuery, params);
    const stats = statsResult.rows[0];

    // Get order statistics
    const orderStatsQuery = `
      SELECT
        COUNT(*) as total_orders,
        COUNT(*) FILTER (WHERE o.status = 'pending') as pending_orders,
        COUNT(*) FILTER (WHERE o.status = 'confirmed') as confirmed_orders,
        COUNT(*) FILTER (WHERE o.status NOT IN ('shipped', 'delivered', 'cancelled')) as awaiting_shipment
      FROM src_orders o
      WHERE o.created_at >= NOW() - INTERVAL '30 days'
    `;

    const orderStatsResult = await pool.query(orderStatsQuery);
    const orderStats = orderStatsResult.rows[0];

    // Get today's statistics
    const todayQuery = `
      SELECT
        COUNT(*) FILTER (WHERE DATE(s.created_at) = CURRENT_DATE) as todays_shipments,
        COUNT(*) FILTER (WHERE DATE(s.delivered_at) = CURRENT_DATE) as todays_deliveries,
        COUNT(*) FILTER (WHERE s.status NOT IN ('delivered', 'cancelled') 
          AND s.estimated_delivery_date < CURRENT_DATE) as delayed_shipments
      FROM src_shipments s
      WHERE s.is_archived = FALSE
    `;

    const todayResult = await pool.query(todayQuery);
    const todayStats = todayResult.rows[0];

    // Get courier performance
    const courierQuery = `
      SELECT
        cp.name as courier_name,
        COUNT(s.id) as total_shipments,
        COUNT(*) FILTER (WHERE s.status = 'delivered') as delivered,
        COUNT(*) FILTER (WHERE s.status = 'delivery_failed') as failed,
        AVG(CASE WHEN s.delivered_at IS NOT NULL AND s.shipped_at IS NOT NULL 
            THEN EXTRACT(EPOCH FROM (s.delivered_at - s.shipped_at))/86400 
            ELSE NULL END) as avg_delivery_days
      FROM src_shipments s
      LEFT JOIN src_courier_partners cp ON s.courier_partner_id = cp.id
      WHERE s.is_archived = FALSE ${dateFilter}
      GROUP BY cp.name
      ORDER BY total_shipments DESC
      LIMIT 5
    `;

    const courierResult = await pool.query(courierQuery, params);
    const courierPerformance = courierResult.rows;

    // Calculate delivery success rate
    const deliveredCount = parseInt(stats.delivered) || 0;
    const totalShipped = deliveredCount + (parseInt(stats.delivery_failed) || 0);
    const deliverySuccessRate = totalShipped > 0 ? ((deliveredCount / totalShipped) * 100).toFixed(2) : 0;

    res.json({
      success: true,
      data: {
        shipments: {
          total: parseInt(stats.total_shipments) || 0,
          pending: parseInt(stats.pending_shipments) || 0,
          processing: parseInt(stats.processing_shipments) || 0,
          ready_for_dispatch: parseInt(stats.ready_for_dispatch) || 0,
          in_transit: parseInt(stats.in_transit) || 0,
          out_for_delivery: parseInt(stats.out_for_delivery) || 0,
          delivered: parseInt(stats.delivered) || 0,
          delivery_failed: parseInt(stats.delivery_failed) || 0,
          returns: parseInt(stats.returns) || 0,
          cancelled: parseInt(stats.cancelled) || 0,
        },
        orders: {
          total: parseInt(orderStats.total_orders) || 0,
          pending: parseInt(orderStats.pending_orders) || 0,
          confirmed: parseInt(orderStats.confirmed_orders) || 0,
          awaiting_shipment: parseInt(orderStats.awaiting_shipment) || 0,
        },
        financial: {
          cod_collected: parseFloat(stats.cod_collected) || 0,
          cod_pending: parseFloat(stats.cod_pending) || 0,
          total_shipping_cost: parseFloat(stats.total_shipping_cost) || 0,
        },
        operational: {
          todays_shipments: parseInt(todayStats.todays_shipments) || 0,
          todays_deliveries: parseInt(todayStats.todays_deliveries) || 0,
          delayed_shipments: parseInt(todayStats.delayed_shipments) || 0,
          avg_delivery_days: parseFloat(stats.avg_delivery_days) || 0,
          delivery_success_rate: parseFloat(deliverySuccessRate),
        },
        courier_performance: courierPerformance,
      },
    });
  } catch (error) {
    console.error('Dashboard stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch dashboard statistics',
      error: error.message,
    });
  }
};

// ─── Get Orders (for synchronization view) ────────────────────────────────────
const getOrders = async (req, res) => {
  try {
    const { page = 1, limit = 20, status, search, startDate, endDate } = req.query;
    const offset = (page - 1) * limit;

    // Build filters
    const filters = ['1=1'];
    const params = [];
    let paramIndex = 1;

    if (status) {
      filters.push(`o.status = $${paramIndex}`);
      params.push(status);
      paramIndex++;
    }

    if (search) {
      filters.push(`(
        o.order_id ILIKE $${paramIndex} OR 
        o.full_name ILIKE $${paramIndex} OR 
        o.mobile ILIKE $${paramIndex} OR 
        o.email ILIKE $${paramIndex}
      )`);
      params.push(`%${search}%`);
      paramIndex++;
    }

    if (startDate && endDate) {
      filters.push(`o.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`);
      params.push(startDate, endDate);
      paramIndex += 2;
    }

    // Get total count
    const countQuery = `
      SELECT COUNT(*) as total
      FROM src_orders o
      WHERE ${filters.join(' AND ')}
    `;
    const countResult = await pool.query(countQuery, params);
    const total = parseInt(countResult.rows[0].total);

    // Get orders with shipment info
    params.push(limit, offset);
    const ordersQuery = `
      SELECT 
        o.*,
        s.id as shipment_id,
        s.shipment_id as shipment_number,
        s.status as shipment_status,
        s.tracking_number,
        cp.name as courier_name,
        (SELECT COUNT(*) FROM src_order_items WHERE order_id = o.id) as item_count
      FROM src_orders o
      LEFT JOIN src_shipments s ON o.id = s.order_id AND s.is_archived = FALSE
      LEFT JOIN src_courier_partners cp ON s.courier_partner_id = cp.id
      WHERE ${filters.join(' AND ')}
      ORDER BY o.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    const ordersResult = await pool.query(ordersQuery, params);

    res.json({
      success: true,
      data: {
        orders: ordersResult.rows,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    console.error('Get orders error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch orders',
      error: error.message,
    });
  }
};

// ─── Get Order Details ─────────────────────────────────────────────────────────
const getOrderDetails = async (req, res) => {
  try {
    const { id } = req.params;

    // Get order with items
    const orderQuery = `
      SELECT 
        o.*,
        (SELECT json_agg(json_build_object(
          'id', oi.id,
          'title', oi.title,
          'size', oi.size,
          'color', oi.color,
          'sku', oi.sku,
          'quantity', oi.quantity,
          'price', oi.price,
          'image_url', oi.image_url
        )) FROM src_order_items oi WHERE oi.order_id = o.id) as items,
        s.id as shipment_id,
        s.shipment_id as shipment_number,
        s.status as shipment_status,
        s.tracking_number,
        s.estimated_delivery_date,
        cp.name as courier_name
      FROM src_orders o
      LEFT JOIN src_shipments s ON o.id = s.order_id AND s.is_archived = FALSE
      LEFT JOIN src_courier_partners cp ON s.courier_partner_id = cp.id
      WHERE o.id = $1
    `;

    const orderResult = await pool.query(orderQuery, [id]);

    if (orderResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Order not found',
      });
    }

    res.json({
      success: true,
      data: orderResult.rows[0],
    });
  } catch (error) {
    console.error('Get order details error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch order details',
      error: error.message,
    });
  }
};

// ─── Get Shipments List ────────────────────────────────────────────────────────
const getShipments = async (req, res) => {
  try {
    const { 
      page = 1, 
      limit = 20, 
      status, 
      courier_id,
      search, 
      startDate, 
      endDate 
    } = req.query;
    
    const offset = (page - 1) * limit;

    // Build filters
    const filters = ['s.is_archived = FALSE'];
    const params = [];
    let paramIndex = 1;

    if (status) {
      filters.push(`s.status = $${paramIndex}`);
      params.push(status);
      paramIndex++;
    }

    if (courier_id) {
      filters.push(`s.courier_partner_id = $${paramIndex}`);
      params.push(courier_id);
      paramIndex++;
    }

    if (search) {
      filters.push(`(
        s.shipment_id ILIKE $${paramIndex} OR 
        s.tracking_number ILIKE $${paramIndex} OR 
        o.order_id ILIKE $${paramIndex} OR
        o.full_name ILIKE $${paramIndex} OR
        o.mobile ILIKE $${paramIndex}
      )`);
      params.push(`%${search}%`);
      paramIndex++;
    }

    if (startDate && endDate) {
      filters.push(`s.created_at BETWEEN $${paramIndex} AND $${paramIndex + 1}`);
      params.push(startDate, endDate);
      paramIndex += 2;
    }

    // Get total count
    const countQuery = `
      SELECT COUNT(*) as total
      FROM src_shipments s
      LEFT JOIN src_orders o ON s.order_id = o.id
      WHERE ${filters.join(' AND ')}
    `;
    const countResult = await pool.query(countQuery, params);
    const total = parseInt(countResult.rows[0].total);

    // Get shipments
    params.push(limit, offset);
    const shipmentsQuery = `
      SELECT 
        s.*,
        o.order_id,
        o.full_name as customer_name,
        o.mobile as customer_phone,
        o.email as customer_email,
        o.total as order_total,
        o.payment_method,
        o.payment_status,
        cp.name as courier_name,
        cp.logo_url as courier_logo,
        w.name as warehouse_name,
        u_packer.name as packer_name,
        u_dispatcher.name as dispatcher_name
      FROM src_shipments s
      LEFT JOIN src_orders o ON s.order_id = o.id
      LEFT JOIN src_courier_partners cp ON s.courier_partner_id = cp.id
      LEFT JOIN src_warehouses w ON s.warehouse_id = w.id
      LEFT JOIN src_users u_packer ON s.assigned_packer_id = u_packer.id
      LEFT JOIN src_users u_dispatcher ON s.assigned_dispatcher_id = u_dispatcher.id
      WHERE ${filters.join(' AND ')}
      ORDER BY s.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    const shipmentsResult = await pool.query(shipmentsQuery, params);

    res.json({
      success: true,
      data: {
        shipments: shipmentsResult.rows,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    console.error('Get shipments error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch shipments',
      error: error.message,
    });
  }
};

// ─── Get Shipment Details ──────────────────────────────────────────────────────
const getShipmentDetails = async (req, res) => {
  try {
    const { id } = req.params;

    // Get shipment with all related data
    const shipmentQuery = `
      SELECT 
        s.*,
        o.order_id,
        o.full_name as customer_name,
        o.mobile as customer_phone,
        o.email as customer_email,
        o.address,
        o.city,
        o.state,
        o.pincode,
        o.total as order_total,
        o.payment_method,
        o.payment_status,
        cp.name as courier_name,
        cp.logo_url as courier_logo,
        w.name as warehouse_name,
        u_packer.name as packer_name,
        u_dispatcher.name as dispatcher_name,
        u_delivery.name as delivery_person_name,
        (SELECT json_agg(json_build_object(
          'id', si.id,
          'product_title', si.product_title,
          'product_sku', si.product_sku,
          'quantity', si.quantity,
          'unit_price', si.unit_price
        )) FROM src_shipment_items si WHERE si.shipment_id = s.id) as items
      FROM src_shipments s
      LEFT JOIN src_orders o ON s.order_id = o.id
      LEFT JOIN src_courier_partners cp ON s.courier_partner_id = cp.id
      LEFT JOIN src_warehouses w ON s.warehouse_id = w.id
      LEFT JOIN src_users u_packer ON s.assigned_packer_id = u_packer.id
      LEFT JOIN src_users u_dispatcher ON s.assigned_dispatcher_id = u_dispatcher.id
      LEFT JOIN src_users u_delivery ON s.assigned_delivery_person_id = u_delivery.id
      WHERE s.id = $1
    `;

    const shipmentResult = await pool.query(shipmentQuery, [id]);

    if (shipmentResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Shipment not found',
      });
    }

    // Get tracking events
    const trackingQuery = `
      SELECT *
      FROM src_shipment_tracking_events
      WHERE shipment_id = $1
      ORDER BY event_timestamp DESC
    `;
    const trackingResult = await pool.query(trackingQuery, [id]);

    // Get audit logs
    const auditQuery = `
      SELECT 
        sal.*,
        u.name as performed_by_name
      FROM src_shipment_audit_logs sal
      LEFT JOIN src_users u ON sal.performed_by = u.id
      WHERE sal.shipment_id = $1
      ORDER BY sal.created_at DESC
      LIMIT 50
    `;
    const auditResult = await pool.query(auditQuery, [id]);

    const shipment = shipmentResult.rows[0];
    shipment.tracking_events = trackingResult.rows;
    shipment.audit_logs = auditResult.rows;

    res.json({
      success: true,
      data: shipment,
    });
  } catch (error) {
    console.error('Get shipment details error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch shipment details',
      error: error.message,
    });
  }
};

// ─── Create Shipment ───────────────────────────────────────────────────────────
const createShipment = async (req, res) => {
  const client = await pool.connect();
  
  try {
    await client.query('BEGIN');

    const {
      order_id,
      warehouse_id,
      courier_partner_id,
      shipment_method = 'standard',
      weight,
      length,
      width,
      height,
      special_instructions,
      items,
    } = req.body;

    // Validate order exists
    const orderCheck = await client.query(
      'SELECT * FROM src_orders WHERE id = $1',
      [order_id]
    );

    if (orderCheck.rows.length === 0) {
      throw new Error('Order not found');
    }

    const order = orderCheck.rows[0];

    // Check if shipment already exists
    const existingShipment = await client.query(
      'SELECT id FROM src_shipments WHERE order_id = $1 AND is_archived = FALSE',
      [order_id]
    );

    if (existingShipment.rows.length > 0) {
      throw new Error('Shipment already exists for this order');
    }

    // Generate shipment ID
    const shipmentIdResult = await client.query(
      `SELECT 'SHP' || TO_CHAR(NOW(), 'YYMMDD') || LPAD(NEXTVAL('shipment_id_seq')::TEXT, 6, '0') as shipment_id`
    );
    const shipment_id = shipmentIdResult.rows[0].shipment_id;

    // Determine payment method
    const payment_method = order.payment_status === 'paid' ? 'prepaid' : 'cod';
    const cod_amount = payment_method === 'cod' ? order.total : 0;

    // Calculate volumetric weight
    const volumetric_weight = length && width && height 
      ? (length * width * height) / 5000 
      : null;

    // Insert shipment
    const insertQuery = `
      INSERT INTO src_shipments (
        shipment_id, order_id, warehouse_id, courier_partner_id,
        shipment_method, payment_method, cod_amount,
        weight, length, width, height, volumetric_weight,
        special_instructions, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW())
      RETURNING *
    `;

    const shipmentResult = await client.query(insertQuery, [
      shipment_id,
      order_id,
      warehouse_id,
      courier_partner_id,
      shipment_method,
      payment_method,
      cod_amount,
      weight,
      length,
      width,
      height,
      volumetric_weight,
      special_instructions,
      'pending',
    ]);

    const newShipment = shipmentResult.rows[0];

    // Insert shipment items
    if (items && items.length > 0) {
      for (const item of items) {
        await client.query(
          `INSERT INTO src_shipment_items (
            shipment_id, order_item_id, product_id, variant_id,
            product_title, product_sku, variant_name, quantity,
            unit_price, total_price
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            newShipment.id,
            item.order_item_id,
            item.product_id,
            item.variant_id,
            item.product_title,
            item.product_sku,
            item.variant_name,
            item.quantity,
            item.unit_price,
            item.total_price || (item.quantity * item.unit_price),
          ]
        );
      }
    }

    // Create audit log
    await client.query(
      `INSERT INTO src_shipment_audit_logs
         (shipment_id, action_type, action_category, performed_by,
          performed_by_role, performed_by_name, change_summary, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,NOW())`,
      [newShipment.id, 'created', 'shipment', req.user.id,
       req.user.role, req.user.name, 'Shipment created']
    );

    await client.query('COMMIT');

    try {
      const ShippingOrch = require('../services/ShippingOrchestratorService');
      ShippingOrch.emitShippingEvent('shipping:shipment_created', { order_id: newShipment.order_id, shipment_id: newShipment.id });
      ShippingOrch.triggerAutoPrintIfEligible('shipment_created', { orderId: newShipment.order_id, shipmentId: newShipment.id, actorId: req.user.id }).catch(() => {});
    } catch (_) {}

    // Send shipment created email
    try {
      const orderData = await pool.query(
        `SELECT o.email, o.full_name, s.*, cp.name AS courier_name
         FROM src_shipments s
         LEFT JOIN src_orders o ON s.order_id = o.id
         LEFT JOIN src_courier_partners cp ON s.courier_partner_id = cp.id
         WHERE s.id = $1`, [newShipment.id]
      );
      if (orderData.rows[0]?.email) {
        sendShipmentCreated(orderData.rows[0].email, orderData.rows[0].full_name, orderData.rows[0]).catch(() => {});
      }
    } catch {}

    res.status(201).json({
      success: true,
      message: 'Shipment created successfully',
      data: newShipment,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Create shipment error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create shipment',
    });
  } finally {
    client.release();
  }
};

module.exports = {
  getDashboardStats,
  getOrders,
  getOrderDetails,
  getShipments,
  getShipmentDetails,
  createShipment,
};
