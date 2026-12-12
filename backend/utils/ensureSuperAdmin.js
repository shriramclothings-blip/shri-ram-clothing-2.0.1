/**
 * Ensure Super Admin Auto-Creation
 * Called from inside initDB() — AFTER all tables are created.
 * Guarantees src_users exists when this runs.
 */

const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');

async function ensureSuperAdmin() {
    try {
        const adminEmail    = process.env.ADMIN_EMAIL    || 'admin@shriramclothings.in';
        const adminPassword = process.env.ADMIN_PASSWORD || 'Noren@Admin2024';
        const adminName     = process.env.ADMIN_NAME     || 'Shri Ram Clothings Admin';

        const hashedPassword = await bcrypt.hash(adminPassword, 10);

        // Upsert — creates if missing, upgrades role if already exists
        const result = await pool.query(
            `INSERT INTO src_users (name, email, password, role, phone)
             VALUES ($1, $2, $3, 'super_admin', '+919999999999')
             ON CONFLICT (email) DO UPDATE
               SET role     = 'super_admin',
                   password = CASE
                                WHEN src_users.password = 'whatsapp_login' OR src_users.password IS NULL
                                THEN EXCLUDED.password
                                ELSE src_users.password
                              END
             RETURNING id, name, email, role, (xmax = 0) AS inserted`,
            [adminName, adminEmail, hashedPassword]
        );

        const admin = result.rows[0];
        if (admin.inserted) {
            console.log('═══════════════════════════════════════════════════');
            console.log('🎉 SUPER ADMIN CREATED AUTOMATICALLY');
            console.log('═══════════════════════════════════════════════════');
            console.log(`📧 Email    : ${admin.email}`);
            console.log(`🔑 Password : ${adminPassword}`);
            console.log(`👤 Role     : ${admin.role}`);
            console.log(`🆔 User ID  : ${admin.id}`);
            console.log('═══════════════════════════════════════════════════');
        } else {
            console.log(`✅ Super admin ready: ${admin.email} (${admin.role})`);
        }
    } catch (error) {
        console.error('❌ ensureSuperAdmin error:', error.message);
    }
}

module.exports = { ensureSuperAdmin };
