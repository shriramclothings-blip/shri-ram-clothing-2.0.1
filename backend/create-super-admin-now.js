/**
 * One-time script: Create super admin in live database
 * Run: node create-super-admin-now.js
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

async function run() {
    const url = process.env.DATABASE_URL_1;
    if (!url) {
        console.error('ERROR: DATABASE_URL_1 not set in .env');
        process.exit(1);
    }

    const pool = new Pool({
        connectionString: cleanUrl(url),
        ssl: { rejectUnauthorized: false }
    });

    const email    = process.env.ADMIN_EMAIL    || 'admin@norenfashion.in';
    const password = process.env.ADMIN_PASSWORD || 'Noren@Admin2024';
    const name     = process.env.ADMIN_NAME     || 'NOREN Admin';

    console.log('Connecting to database...');
    const hash = await bcrypt.hash(password, 10);

    const res = await pool.query(
        `INSERT INTO src_users (name, email, password, role, phone)
         VALUES ($1, $2, $3, 'super_admin', '+919999999999')
         ON CONFLICT (email) DO UPDATE
           SET role     = 'super_admin',
               password = $3
         RETURNING id, name, email, role`,
        [name, email, hash]
    );

    const u = res.rows[0];
    console.log('');
    console.log('═══════════════════════════════════════════════════');
    console.log('✅ SUPER ADMIN READY');
    console.log('═══════════════════════════════════════════════════');
    console.log('ID      :', u.id);
    console.log('Email   :', u.email);
    console.log('Password:', password);
    console.log('Role    :', u.role);
    console.log('═══════════════════════════════════════════════════');
    console.log('Login at: https://norenfastion.shop/login');
    console.log('════════════��══════════════════════════════════════');

    await pool.end();
}

run().catch(e => {
    console.error('ERROR:', e.message);
    process.exit(1);
});
