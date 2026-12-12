require('dotenv').config();
const { pool } = require('./config/db');
(async () => {
  const r = await pool.query(`SELECT column_name, data_type FROM information_schema.columns WHERE table_name='src_packing_records' ORDER BY ordinal_position`);
  console.log('\n=== src_packing_records ===');
  r.rows.forEach(c => console.log(`  ${c.column_name}`));
  process.exit(0);
})();
