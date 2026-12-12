/**
 * Diagnostic endpoint to check WhatsApp setup
 */
const express = require('express');
const router = express.Router();

router.get('/whatsapp-status', async (req, res) => {
    const diagnostics = {
        timestamp: new Date().toISOString(),
        checks: {}
    };

    try {
        // 1. Check if Baileys is installed
        try {
            const baileys = require('@whiskeysockets/baileys');
            diagnostics.checks.baileysInstalled = {
                status: 'OK',
                version: require('@whiskeysockets/baileys/package.json').version
            };
        } catch (err) {
            diagnostics.checks.baileysInstalled = {
                status: 'FAIL',
                error: err.message
            };
        }

        // 2. Check if crypto fallback is working
        try {
            const crypto = require('whatsapp-rust-bridge');
            diagnostics.checks.cryptoFallback = {
                status: 'OK',
                hkdfAvailable: typeof crypto.hkdf === 'function',
                md5Available: typeof crypto.md5 === 'function'
            };
        } catch (err) {
            diagnostics.checks.cryptoFallback = {
                status: 'FAIL',
                error: err.message
            };
        }

        // 3. Check database connection
        try {
            const { pool } = require('../config/db');
            const result = await pool.query('SELECT COUNT(*) FROM wa_instances');
            diagnostics.checks.database = {
                status: 'OK',
                instances: parseInt(result.rows[0].count)
            };
        } catch (err) {
            diagnostics.checks.database = {
                status: 'FAIL',
                error: err.message
            };
        }

        // 4. Check if WhatsApp service can be loaded
        try {
            const whatsappService = require('../services/whatsappService');
            diagnostics.checks.whatsappService = {
                status: 'OK',
                loaded: true
            };
        } catch (err) {
            diagnostics.checks.whatsappService = {
                status: 'FAIL',
                error: err.message
            };
        }

        res.json(diagnostics);
    } catch (err) {
        res.status(500).json({
            error: 'Diagnostic check failed',
            message: err.message
        });
    }
});

module.exports = router;
