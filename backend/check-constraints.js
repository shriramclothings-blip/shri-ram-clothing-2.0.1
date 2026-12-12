require('dotenv').config();
const { pool } = require('./config/db');
(async () => {
  const r = await pool.query(`
    SELECT conname, pg_get_constraintdef(oid) AS def
    FROM pg_constraint
    WHERE conrelid = 'src_shipment_tracking_events'::regclass
    ORDER BY conname
  `);
  console.log('\n=== src_shipment_tracking_events constraints ===');
  r.rows.forEach(c => console.log(`  ${c.conname}: ${c.def}`));
  process.exit(0);
})();
