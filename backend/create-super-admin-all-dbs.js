/**
 * Creates super admin on ALL 3 databases
 */
require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

function cleanUrl(raw) {
    return raw
        .replace(/[?&]sslmode=[^&]*/g, '')
        .replace(/[?&]channel_binding=[^&]*/g, '')
        .replace(/\?&/, '?')
        .replace(/[?&]+$/, '');
}

async function createOnDb(dbName, url) {
    const pool = new Pool({ connectionString: cleanUrl(url), ssl: { rejectUnauthorized: false } });
    const email    = process.env.ADMIN_EMAIL    || 'admin@norenfashion.in';
    const password = process.env.ADMIN_PASSWORD || 'Noren@Admin2024';
    const name     = 'NOREN Admin';

    try {
        const hash = await bcrypt.hash(password, 10);
        const res = await pool.query(
            `INSERT INTO src_users (name, email, password, role, phone)
             VALUES ($1, $2, $3, 'super_admin', '+919999999999')
             ON CONFLICT (email) DO UPDATE
               SET role = 'super_admin', password = $3
             RETURNING id, email, role`,
            [name, email, hash]
        );
        const u = res.rows[0];
        console.log(`✅ ${dbName}: ID=${u.id}  ${u.email}  role=${u.role}`);
    } catch (e) {
        console.log(`❌ ${dbName}: ${e.message}`);
    } finally {
        await pool.end();
    }
}

async function run() {
    const dbs = [
        ['DB1', process.env.DATABASE_URL_1],
        ['DB2', process.env.DATABASE_URL_2],
        ['DB3', process.env.DATABASE_URL_3],
    ].filter(([, url]) => url);

    console.log(`\nCreating super admin on ${dbs.length} database(s)...\n`);
    for (const [name, url] of dbs) {
        await createOnDb(name, url);
    }
    console.log('\nEmail   : admin@norenfashion.in');
    console.log('Password: Noren@Admin2024');
    console.log('Login   : https://norenfastion.shop/login\n');
}

run().catch(e => { console.error('Fatal:', e.message); process.exit(1); });
