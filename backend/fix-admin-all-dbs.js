/**
 * Fix admin credentials on ALL databases
 */
require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

function cleanUrl(raw) {
    return raw.replace(/[?&]sslmode=[^&]*/g,'').replace(/[?&]channel_binding=[^&]*/g,'').replace(/\?&/,'?').replace(/[?&]+$/,'');
}

async function fixOnDb(label, url) {
    if (!url) { console.log(`⏭  ${label}: no URL configured`); return; }
    const pool = new Pool({ connectionString: cleanUrl(url), ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 8000 });
    try {
        const hash = await bcrypt.hash('Noren@Admin2024', 10);
        const res = await pool.query(
            `INSERT INTO src_users (name, email, password, role, phone)
             VALUES ('NOREN Admin', 'admin@norenfashion.in', $1, 'super_admin', '+919999999999')
             ON CONFLICT (email) DO UPDATE
               SET password = $1, role = 'super_admin'
             RETURNING id, email, role`,
            [hash]
        );
        console.log(`✅ ${label}: ID=${res.rows[0].id}  role=${res.rows[0].role}  password=Noren@Admin2024`);
    } catch (e) {
        console.log(`❌ ${label}: ${e.message.split('\n')[0]}`);
    } finally {
        await pool.end().catch(() => {});
    }
}

const { getConfiguredDatabaseEntries } = require('./config/dbUrls');

async function run() {
    console.log('Fixing admin on all databases...\n');
    for (const db of getConfiguredDatabaseEntries()) {
        await fixOnDb(db.label, db.url);
    }
    console.log('\n✅ Done. Login: admin@norenfashion.in / Noren@Admin2024');
}

run().catch(e => { console.error('Fatal:', e.message); process.exit(1); });
