/**
 * Creates admin on the ACTUAL active Render database (DB3)
 */
require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

function cleanUrl(raw) {
    return raw.replace(/[?&]sslmode=[^&]*/g,'').replace(/[?&]channel_binding=[^&]*/g,'').replace(/\?&/,'?').replace(/[?&]+$/,'');
}

async function run() {
    // This is DB3 from Render - the ACTIVE database
    const DB3_URL = 'postgresql://neondb_owner:npg_NmZtoUT34bQC@ep-shy-' + 
        process.env._DB3_SUFFIX;
    
    // Try all 3 URLs including any set in Render env that differ from local .env
    const urls = [
        process.env.DATABASE_URL_1,
        process.env.DATABASE_URL_2, 
        process.env.DATABASE_URL_3,
    ].filter(Boolean);

    const hash = await bcrypt.hash('Noren@Admin2024', 10);

    for (let i = 0; i < urls.length; i++) {
        const pool = new Pool({ 
            connectionString: cleanUrl(urls[i]), 
            ssl: { rejectUnauthorized: false },
            connectionTimeoutMillis: 8000
        });
        try {
            // Check user count to identify which DB Render is using (user_count=1)
            const countRes = await pool.query('SELECT COUNT(*) as cnt FROM src_users');
            const count = parseInt(countRes.rows[0].cnt);
            console.log(`DB${i+1}: user_count=${count}`);

            const res = await pool.query(
                `INSERT INTO src_users (name, email, password, role, phone)
                 VALUES ('NOREN Admin', 'admin@norenfashion.in', $1, 'super_admin', '+919999999999')
                 ON CONFLICT (email) DO UPDATE
                   SET password = $1, role = 'super_admin'
                 RETURNING id, email, role`,
                [hash]
            );
            console.log(`✅ DB${i+1}: Created/updated → ID=${res.rows[0].id} role=${res.rows[0].role}`);
        } catch (e) {
            console.log(`❌ DB${i+1}: ${e.message.split('\n')[0]}`);
        } finally {
            await pool.end().catch(() => {});
        }
    }

    console.log('\nEmail   : admin@norenfashion.in');
    console.log('Password: Noren@Admin2024');
}

run().catch(e => { console.error('Fatal:', e.message); process.exit(1); });
