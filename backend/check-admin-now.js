require('dotenv').config();
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

function cleanUrl(raw) {
    return raw.replace(/[?&]sslmode=[^&]*/g,'').replace(/[?&]channel_binding=[^&]*/g,'').replace(/\?&/,'?').replace(/[?&]+$/,'');
}

async function run() {
    const pool = new Pool({ connectionString: cleanUrl(process.env.DATABASE_URL_1), ssl: { rejectUnauthorized: false } });

    // 1. Check what's in the DB
    const res = await pool.query(
        'SELECT id, name, email, role, LEFT(password,20) as pw_preview FROM src_users WHERE email = $1',
        ['admin@norenfashion.in']
    );

    if (res.rows.length === 0) {
        console.log('❌ User NOT FOUND in database — will create now...');

        const hash = await bcrypt.hash('Noren@Admin2024', 10);
        const ins = await pool.query(
            `INSERT INTO src_users (name, email, password, role, phone)
             VALUES ('NOREN Admin', 'admin@norenfashion.in', $1, 'super_admin', '+919999999999')
             RETURNING id, email, role`,
            [hash]
        );
        console.log('✅ Created:', ins.rows[0]);
    } else {
        const user = res.rows[0];
        console.log('Found user:', user);

        // 2. Test password match
        const fullRes = await pool.query('SELECT password FROM src_users WHERE email = $1', ['admin@norenfashion.in']);
        const storedHash = fullRes.rows[0].password;
        const match = await bcrypt.compare('Noren@Admin2024', storedHash);
        console.log('Password match:', match);

        if (!match) {
            console.log('❌ Password mismatch — resetting password...');
            const newHash = await bcrypt.hash('Noren@Admin2024', 10);
            await pool.query(
                'UPDATE src_users SET password = $1, role = $2 WHERE email = $3',
                [newHash, 'super_admin', 'admin@norenfashion.in']
            );
            console.log('✅ Password reset to: Noren@Admin2024');
        } else {
            console.log('✅ Password is correct');
            if (user.role !== 'super_admin') {
                await pool.query('UPDATE src_users SET role = $1 WHERE email = $2', ['super_admin', 'admin@norenfashion.in']);
                console.log('✅ Role upgraded to super_admin');
            }
        }
    }

    await pool.end();
    console.log('\n--- Login credentials ---');
    console.log('Email   : admin@norenfashion.in');
    console.log('Password: Noren@Admin2024');
    console.log('URL     : https://norenfastion.shop/login');
}

run().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
