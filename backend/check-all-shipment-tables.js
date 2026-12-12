require('dotenv').config();
const { pool } = require('./config/db');
(async () => {
  const tables = [
    'src_shipments',
    'src_shipment_tracking_events',
    'src_shipment_audit_logs',
    'src_packing_records',
    'src_dispatch_manifests',
    'src_return_shipments',
    'src_rto_shipments',
    'src_courier_partners',
    'src_courier_service_configs',
    'src_warehouse_tasks',
  ];
  for (const t of tables) {
    try {
      const r = await pool.query(
        `SELECT column_name, data_type FROM information_schema.columns WHERE table_name=$1 ORDER BY ordinal_position`, [t]
      );
      console.log(`\n=== ${t} (${r.rows.length} cols) ===`);
      r.rows.forEach(c => console.log(`  ${c.column_name}  (${c.data_type})`));
    } catch(e) { console.log(`\n=== ${t} — ERROR: ${e.message}`); }
  }
  process.exit(0);
})();
