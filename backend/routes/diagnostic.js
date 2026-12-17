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
        // 1. Check if Baileys is installed (ESM load)
        try {
            const { getBaileys } = require('../utils/baileysLoader');
            await getBaileys();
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

        // 2. Native Node.js WebCrypto / Cipher support
        diagnostics.checks.nodeCrypto = {
            status: 'OK',
            nodeVersion: process.version,
        };

        // 3. Check database connection & live WhatsApp instances
        try {
            const { pool } = require('../config/db');
            const result = await pool.query(
                'SELECT instance_name, status, phone_number, is_default, instance_type, device_code FROM wa_instances ORDER BY is_default DESC, id ASC'
            );
            diagnostics.checks.database = {
                status: 'OK',
                instances: result.rows.length,
                records: result.rows,
            };
        } catch (err) {
            diagnostics.checks.database = {
                status: 'FAIL',
                error: err.message
            };
        }

        // 4. Check live in-memory sockets in WhatsAppService
        try {
            const whatsappService = require('../services/whatsappService');
            const liveInstances = [];
            for (const [name, inst] of (whatsappService.instances || new Map()).entries()) {
                liveInstances.push({
                    instanceName: name,
                    state: inst.state,
                    readyForMessages: Boolean(inst.readyForMessages),
                    phoneNumber: inst.phoneNumber || null,
                    lastError: inst.lastError || null,
                });
            }
            diagnostics.checks.whatsappService = {
                status: 'OK',
                loaded: true,
                sendDocumentAvailable: typeof whatsappService.sendDocument === 'function',
                sendTextAvailable: typeof whatsappService.sendText === 'function',
                isReady: whatsappService.isReady(),
                defaultConnected: whatsappService.getDefaultInstance(),
                liveInstances,
                queuedMessages: whatsappService.messageQueue?.length || 0,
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
