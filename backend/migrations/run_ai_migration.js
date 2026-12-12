const { pool } = require('../config/db');
const fs = require('fs');
const path = require('path');

(async () => {
  try {
    console.log('🔄 Running AI order flag migration...');
    const sql = fs.readFileSync(path.join(__dirname, 'add_ai_order_flag.sql'), 'utf8');
    await pool.query(sql);
    console.log('✅ Migration completed successfully');
    
    // Check if column exists
    const check = await pool.query(`
      SELECT column_name, data_type, column_default 
      FROM information_schema.columns 
      WHERE table_name='src_orders' AND column_name='placed_by_ai'
    `);
    console.log('📊 Column info:', check.rows[0]);
    
    // Count AI orders
    const count = await pool.query('SELECT COUNT(*) FROM src_orders WHERE placed_by_ai=true');
    console.log(`🤖 AI orders found: ${count.rows[0].count}`);
    
    await pool.end();
    process.exit(0);
  } catch (err) {
    console.error('❌ Migration failed:', err.message);
    console.error(err.stack);
    process.exit(1);
  }
})();
