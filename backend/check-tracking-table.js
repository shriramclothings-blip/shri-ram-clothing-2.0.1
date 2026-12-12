require('dotenv').config();
const { pool } = require('./config/db');
(async () => {
  const tables = ['src_shipment_tracking_events', 'src_shipment_audit_logs'];
  for (const t of tables) {
    const r = await pool.query(`SELECT column_name, data_type FROM information_schema.columns WHERE table_name=$1 ORDER BY ordinal_position`, [t]);
    console.log(`\n=== ${t} ===`);
    r.rows.forEach(c => console.log(`  ${c.column_name}  (${c.data_type})`));
  }
  process.exit(0);
})();
