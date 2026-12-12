require('dotenv').config();
const { pool } = require('./config/db');
(async () => {
  try {
    const r = await pool.query(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'src_shipments' 
      ORDER BY ordinal_position
    `);
    console.log('\n=== src_shipments columns ===');
    r.rows.forEach(c => console.log(`  ${c.column_name}  (${c.data_type})`));
    process.exit(0);
  } catch(e) {
    console.error(e.message);
    process.exit(1);
  }
})();
