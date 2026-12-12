/**
 * WhatsApp Service - Industrial Grade Implementation
 * Using @whiskeysockets/baileys for WhatsApp Web API
 *
 * Session strategy:
 *   - Auth state is stored in PostgreSQL (wa_instances.session_data) via
 *     databaseAuthState.js, NOT in /tmp.  Sessions survive container
 *     restarts / Render redeployments without any manual QR scan.
 *   - On startup, restoreSessionsFromDB() finds every previously-connected
 *     instance and reconnects automatically using the saved session.
 *   - Hard-reject codes (401, 403, 405, 428, 440) wipe session_data from
 *     DB and stop — the admin clicks "Generate QR" to start fresh.
 *   - Transient errors (500, 503, 515) retry with exponential backoff
 *     (3s → 6s → 12s → 24s → 48s), capped at 5 attempts.
 *
 * Key design decisions:
 *   - Version [2, 3000, 1046643169] is explicitly specified because
 *     the bundled version in Baileys is outdated and causes 405 errors.
 *   - Using Baileys 6.7.7 (pure JavaScript, no Rust dependencies)
 *   - Socket is explicitly end()ed before removing from memory to stop
 *     stale event callbacks firing on a deleted instance.
 *   - Queue processor skips silently when no connected instance exists.
 *
 * @module services/whatsappService
 */

const makeWASocket       = require('@whiskeysockets/baileys').default;
const {
    DisconnectReason,
    Browsers,
    delay,
    fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');
const { useDatabaseAuthState } = require('../utils/databaseAuthState');
const pino = require('pino');
const { pool } = require('../config/db');

class WhatsAppService {
    constructor() {
        this.instances          = new Map();  // instanceName → { socket, state, qr, phoneNumber, ... }
        this.messageQueue       = [];
        this.isProcessingQueue  = false;
        this.rateLimitPerMinute = 20;
        this.messagesSentThisMinute = 0;
        this.reconnectAttempts  = new Map();  // instanceName → attempt count
        this.maxReconnectAttempts = 5;

        this._initializeAsync();
        console.log('✅ WhatsApp Service initialized (DB-persisted sessions)');
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Boot
    // ─────────────────────────────────────────────────────────────────────────

    async _initializeAsync() {
        try {
            setInterval(() => { this.messagesSentThisMinute = 0; }, 60000);
            setInterval(() => this.processQueue(), 3000);
            
            this.initialized = true;
            console.log('✅ WhatsApp Service timers started');
            // Give DB pool 5 s to settle before restoring sessions
            setTimeout(() => this.restoreSessionsFromDB(), 5000);
        } catch (err) {
            console.error('⚠️ WhatsApp Service init error (non-fatal):', err.message);
        }
    }

    /**
     * On every server boot, reconnect instances that have saved session_data.
     * useDatabaseAuthState handles the actual key loading — this just triggers createInstance.
     */
    async restoreSessionsFromDB() {
        try {
            console.log('🔄 Restoring WhatsApp sessions from database...');

            const result = await pool.query(
                `SELECT instance_name
                 FROM   wa_instances
                 WHERE  is_active    = true
                   AND  status       IN ('connected', 'connecting', 'reconnecting')
                   AND  session_data IS NOT NULL`
            );

            if (result.rows.length === 0) {
                console.log('ℹ️  No active WhatsApp sessions to restore');
                return;
            }

            console.log(`📦 Restoring ${result.rows.length} session(s)…`);

            for (const row of result.rows) {
                await delay(2000);   // stagger — avoid hammering WA servers
                try {
                    console.log(`🔄 Restoring: ${row.instance_name}`);
                    await this.createInstance(row.instance_name);
                } catch (err) {
                    console.error(`❌ Failed to restore ${row.instance_name}:`, err.message);
                }
            }
        } catch (err) {
            console.error('❌ Error restoring sessions:', err.message);
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Instance lifecycle
    // ─────────────────────────────────────────────────────────────────────────

    async createInstance(instanceName) {
        try {
            if (this.instances.has(instanceName)) {
                const inst = this.instances.get(instanceName);
                // If already connected, just return success
                if (inst.state === 'connected') {
                    console.log(`⚠️  Instance ${instanceName} already connected — skipping`);
                    return { success: false, message: 'Instance already connected' };
                }
                // If in-memory but NOT connected (stuck), remove it and recreate
                console.log(`♻️  Instance ${instanceName} in memory but not connected (state: ${inst.state}) — removing and recreating`);
                try { inst.socket?.end(undefined); } catch (_) {}
                this.instances.delete(instanceName);
            }

            // Upsert DB row
            const existing = await pool.query(
                'SELECT id FROM wa_instances WHERE instance_name = $1',
                [instanceName]
            );
            if (existing.rows.length === 0) {
                await pool.query(
                    `INSERT INTO wa_instances (instance_name, status)
                     VALUES ($1, 'connecting')`,
                    [instanceName]
                );
            } else {
                await pool.query(
                    `UPDATE wa_instances
                     SET status = 'connecting', updated_at = CURRENT_TIMESTAMP
                     WHERE instance_name = $1`,
                    [instanceName]
                );
            }

            // ── Auth state: DB-only (no filesystem backup) ───────────────────
            // useDatabaseAuthState stores each key individually on every write.
            // No monolithic JSON blob = no corruption = no Bad MAC loops.
            const dbAuth = await useDatabaseAuthState(instanceName);

            // Fetch latest WA Web version from Baileys
            const { version, isLatest } = await fetchLatestBaileysVersion();
            console.log(`📋 Using WA Web version: ${version.join('.')} (isLatest: ${isLatest})`);

            console.log(`🔧 Creating WhatsApp socket for ${instanceName}…`);

            // Custom logger: intercept Bad MAC from Baileys internals.
            // These never surface as socket 'error' events.
            let badMacDetected = false;
            const baileysLogger = pino({ level: 'silent' });
            const _origError = baileysLogger.error?.bind(baileysLogger);
            baileysLogger.error = (...args) => {
                const msg = JSON.stringify(args);
                if (!badMacDetected && (msg.includes('Bad MAC') || msg.includes('Failed to decrypt'))) {
                    badMacDetected = true;
                    console.error(`🔴 [${instanceName}] Bad MAC — wiping corrupt session`);
                    pool.query(
                        `UPDATE wa_instances SET session_data = NULL, status = 'disconnected',
                         phone_number = NULL, updated_at = CURRENT_TIMESTAMP
                         WHERE instance_name = $1`,
                        [instanceName]
                    ).then(() => {
                        const inst = this.instances.get(instanceName);
                        if (inst?.socket) { try { inst.socket.end(undefined); } catch (_) {} }
                        this.instances.delete(instanceName);
                        console.error(`🔴 [${instanceName}] Session wiped — go to WhatsApp Manager and scan QR`);
                    }).catch(e => console.error('Bad MAC DB wipe failed:', e.message));
                }
                if (_origError) _origError(...args);
            };

            const sock = makeWASocket({
                version,
                auth: dbAuth.state,
                browser: Browsers.ubuntu('Chrome'),
                logger: baileysLogger,
                markOnlineOnConnect: false,
                syncFullHistory: false,
                // Add connection stability settings
                connectTimeoutMs: 60000,
                defaultQueryTimeoutMs: 60000,
                keepAliveIntervalMs: 30000,
                retryRequestDelayMs: 2000,
                maxMsgRetryCount: 5,
                // Important: allow time for key exchange
                fireInitQueries: false,
                generateHighQualityLinkPreview: false,
                getMessage: async (key) => {
                    return {
                        conversation: 'Hi'
                    }
                }
            });

            // Register in memory BEFORE attaching event listeners
            this.instances.set(instanceName, {
                socket:      sock,
                dbAuth,                 // DB-backed auth state
                state:       'connecting',
                qr:          null,
                phoneNumber: null,
                connectedAt: null,
                lastError:   null,
                badMacCount: 0
            });

            console.log(`✅ WhatsApp socket created for ${instanceName}`);
            console.log(`🔌 Socket methods available: ${Object.keys(sock).filter(k => typeof sock[k] === 'function').slice(0, 10).join(', ')}...`);
            console.log(`📢 Socket events available: ${sock.ev ? 'YES' : 'NO'}`);

            sock.ev.on('connection.update', update => {
                console.log(`🎯 [${instanceName}] connection.update fired with keys: ${Object.keys(update).join(', ')}`);
                this.handleConnectionUpdate(instanceName, update);
            });
            
            // Catch WebSocket errors before they crash
            sock.ev.on('connection.update', async (update) => {
                if (update.lastDisconnect?.error) {
                    const error = update.lastDisconnect.error;
                    console.log(`⚠️  [${instanceName}] Connection error details:`, {
                        name: error.name,
                        message: error.message,
                        code: error.output?.statusCode,
                        payload: error.output?.payload
                    });
                }
                
                // If connection opens, wait a bit before processing messages
                if (update.connection === 'open') {
                    console.log(`⏳ [${instanceName}] Connection opened, waiting for initialization...`);
                    await delay(3000); // Give time for signal key exchange
                    console.log(`✅ [${instanceName}] Ready to process messages`);
                }
            });
            
            sock.ev.on('error', async err => {
                console.error(`💥 [${instanceName}] Socket error:`, err.message);
                
                // Handle Bad MAC errors (session corruption)
                if (err.message?.includes('Bad MAC') || err.message?.includes('Failed to decrypt')) {
                    const inst = this.instances.get(instanceName);
                    if (inst) {
                        inst.badMacCount = (inst.badMacCount || 0) + 1;
                        console.error(`⚠️  Bad MAC #${inst.badMacCount} — session key mismatch (restored session is corrupt)`);

                        if (inst.badMacCount >= 3) {
                            console.error(`🔴 Bad MAC threshold reached — auto-wiping corrupt session from DB`);
                            console.error(`🔴 Server will show QR code on next restart/deploy`);
                            await pool.query(
                                `UPDATE wa_instances
                                 SET session_data    = NULL,
                                     status          = 'disconnected',
                                     phone_number    = NULL,
                                     updated_at      = CURRENT_TIMESTAMP
                                 WHERE instance_name = $1`,
                                [instanceName]
                            ).catch(e => console.error('DB wipe failed:', e.message));
                            inst.badMacCount = 0;
                            inst.lastError = 'Session wiped due to Bad MAC — please scan QR to reconnect';
                        }
                    }
                    return;
                }
                
                // Don't crash on 515 errors during pairing - they're often transient
                if (err.message?.includes('Stream Errored') || err.message?.includes('515')) {
                    console.warn(`⚠️  Suppressing 515 error during initialization - will retry`);
                    return; // Suppress error, let connection retry naturally
                }
                
                console.error(`Stack:`, err.stack);
            });
            
            sock.ev.on('creds.update', async () => {
                const inst = this.instances.get(instanceName);
                if (!inst) return;
                // DB auth state saves automatically — just call saveCreds()
                await inst.dbAuth.saveCreds();
                console.log(`💾 [${instanceName}] Credentials saved to database`);
            });
            sock.ev.on('messages.upsert', async ({ messages, type }) => {
                try {
                    await this.handleIncomingMessages(instanceName, messages, type);
                } catch (msgError) {
                    console.error(`❌ Error handling message:`, msgError.message);
                    // Don't crash - continue processing other messages
                }
            });
            sock.ev.on('messages.update', async (updates) => {
                try {
                    await this.handleMessageStatusUpdates(instanceName, updates);
                } catch (updateError) {
                    console.error(`❌ Error handling message update:`, updateError.message);
                    // Don't crash - continue processing
                }
            });

            return { success: true, message: 'Instance created', instanceName };

        } catch (err) {
            console.error(`❌ Error creating instance ${instanceName}:`, err.message);
            await pool.query(
                `UPDATE wa_instances
                 SET status = 'error', updated_at = CURRENT_TIMESTAMP
                 WHERE instance_name = $1`,
                [instanceName]
            ).catch(() => {});
            return { success: false, message: err.message };
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Connection event handler
    // ─────────────────────────────────────────────────────────────────────────

    async handleConnectionUpdate(instanceName, update) {
        try {
            const { connection, lastDisconnect, qr } = update;

            // ── Guard: ignore events fired after the instance was removed
            if (!this.instances.has(instanceName)) {
                console.log(`ℹ️  Event for removed instance ${instanceName} — ignoring`);
                return;
            }
            const instance = this.instances.get(instanceName);

            console.log(`📡 Connection update for ${instanceName}:`, {
                connection,
                hasQR:    !!qr,
                hasError: !!lastDisconnect?.error,
                isNewLogin: !!update.isNewLogin,
                receivedPendingNotifications: !!update.receivedPendingNotifications,
                allUpdateKeys: Object.keys(update)
            });

            // ── QR Code ──────────────────────────────────────────────────────
            if (qr) {
                console.log(`📱 QR Code generated for ${instanceName}, waiting for scan...`);
                console.log(`📝 QR string length: ${qr.length}, prefix: ${qr.substring(0, 20)}...`);
                console.log(`🔗 Socket state: ws=${instance.socket.ws?.readyState}, isOpen=${instance.socket.ws?.readyState === 1}`);
                try {
                    const QRCode    = require('qrcode');
                    const qrDataUrl = await QRCode.toDataURL(qr);

                    instance.qr        = qrDataUrl;
                    instance.state     = 'qr_generated';
                    instance.lastError = null;

                    await pool.query(
                        `UPDATE wa_instances
                         SET qr_code         = $1,
                             qr_generated_at = CURRENT_TIMESTAMP,
                             status          = 'connecting',
                             updated_at      = CURRENT_TIMESTAMP
                         WHERE instance_name = $2`,
                        [qrDataUrl, instanceName]
                    );
                    console.log(`✅ QR code saved to DB for ${instanceName}`);
                } catch (qrErr) {
                    console.error(`❌ QR error for ${instanceName}:`, qrErr.message);
                    instance.lastError = `QR failed: ${qrErr.message}`;
                }
            }

            // ── Connected ─────────────────────────────────────────────────────
            if (connection === 'open') {
                console.log(`✅✅✅ WhatsApp CONNECTED: ${instanceName} ✅✅✅`);
                this.reconnectAttempts.delete(instanceName);

                instance.state       = 'connected';
                instance.connectedAt = new Date();
                instance.qr          = null;
                instance.lastError   = null;

                const phoneNumber    = instance.socket.user?.id?.split(':')[0] || null;
                instance.phoneNumber = phoneNumber;

                console.log(`📞 Phone number: ${phoneNumber}`);

                await pool.query(
                    `UPDATE wa_instances
                     SET status              = 'connected',
                         phone_number        = $1,
                         connected_at        = CURRENT_TIMESTAMP,
                         qr_code             = NULL,
                         session_restored_at = CURRENT_TIMESTAMP,
                         updated_at          = CURRENT_TIMESTAMP
                     WHERE instance_name     = $2`,
                    [phoneNumber, instanceName]
                );
                console.log(`💾 DB updated — ${instanceName} CONNECTED`);
            }

            // ── Disconnected ──────────────────────────────────────────────────
            if (connection === 'close') {
                const statusCode    = lastDisconnect?.error?.output?.statusCode;
                const errorMessage  = lastDisconnect?.error?.message || 'Unknown error';
                const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
                
                // Log full error details for debugging
                console.log(`❌ WhatsApp disconnected: ${instanceName}`, {
                    statusCode, 
                    errorMessage, 
                    shouldReconnect,
                    errorStack: lastDisconnect?.error?.stack?.split('\n').slice(0, 3).join('\n')
                });

                instance.lastError = `Disconnected: ${errorMessage} (code: ${statusCode ?? 'N/A'})`;

                // Hard-reject — session invalid, needs fresh QR
                // 405 = WA server rejected the connection (outdated version or IP issue)
                const HARD_REJECT = [401, 403, 405, 428, 440];
                // Transient — safe to retry
                // 515 is "restart required" but if we're still in QR phase (no keys saved yet),
                // treat it as a hard reject to avoid infinite reconnect loops.
                const TRANSIENT   = [500, 503];

                if (HARD_REJECT.includes(statusCode) || !shouldReconnect) {
                    await this._clearSessionFully(instanceName, statusCode);
                } else if (statusCode === 515) {
                    // 515 during QR phase often means signal keys are still exchanging
                    // Allow one automatic reconnect before giving up
                    const retries = this.reconnectAttempts.get(instanceName) || 0;
                    
                    if (retries === 0) {
                        console.warn(`⚠️  515 error - attempting automatic reconnect (keys may still be syncing)`);
                        this.reconnectAttempts.set(instanceName, 1);
                        
                        // Close and remove old socket from memory
                        const inst = this.instances.get(instanceName);
                        if (inst?.socket) {
                            try { inst.socket.end(undefined); } catch (_) {}
                        }
                        this.instances.delete(instanceName);
                        
                        // Reconnect after delay with existing session files
                        setTimeout(async () => {
                            console.log(`🔄 Auto-reconnecting ${instanceName} with saved credentials...`);
                            await this.createInstance(instanceName);
                        }, 5000);
                        
                        return; // Don't clear session yet
                    } else {
                        console.warn(`⚠️  515 persisted after retry — clearing session`);
                        await this._clearSessionFully(instanceName, statusCode);
                    }
                } else if (TRANSIENT.includes(statusCode) || shouldReconnect) {
                    await this._scheduleReconnect(instanceName, statusCode);
                }
            }

        } catch (err) {
            console.error(`❌ CRITICAL in handleConnectionUpdate(${instanceName}):`, err);
            const inst = this.instances.get(instanceName);
            if (inst) inst.lastError = `Critical error: ${err.message}`;
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Session management helpers
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Fully wipe a session on hard-reject.
     * Closes the socket cleanly before removing from memory so no further
     * events fire on the deleted instance entry.
     * Does NOT auto-restart — admin must click "Generate QR".
     */
    async _clearSessionFully(instanceName, statusCode) {
        console.log(`🚪 ${instanceName} hard-rejected (code ${statusCode}) — wiping session`);

        // End the socket to stop further event callbacks
        const inst = this.instances.get(instanceName);
        if (inst?.socket) {
            try { inst.socket.end(undefined); } catch (_) {}
        }

        this.instances.delete(instanceName);
        this.reconnectAttempts.delete(instanceName);

        await pool.query(
            `UPDATE wa_instances
             SET status          = 'disconnected',
                 session_data    = NULL,
                 phone_number    = NULL,
                 qr_code         = NULL,
                 disconnected_at = CURRENT_TIMESTAMP,
                 updated_at      = CURRENT_TIMESTAMP
             WHERE instance_name = $1`,
            [instanceName]
        );

        console.log(`🧹 Session wiped for ${instanceName} — click "Generate QR" in admin panel to reconnect`);
    }

    /**
     * Schedule a reconnect with exponential backoff for transient errors.
     * After maxReconnectAttempts, falls back to _clearSessionFully.
     */
    async _scheduleReconnect(instanceName, statusCode) {
        const attempts = (this.reconnectAttempts.get(instanceName) || 0) + 1;
        this.reconnectAttempts.set(instanceName, attempts);

        if (attempts > this.maxReconnectAttempts) {
            console.error(`❌ ${instanceName}: max retries reached (${this.maxReconnectAttempts}) — clearing session`);
            await this._clearSessionFully(instanceName, statusCode);
            return;
        }

        // End the stale socket before creating a new one
        const inst = this.instances.get(instanceName);
        if (inst?.socket) {
            try { inst.socket.end(undefined); } catch (_) {}
        }
        this.instances.delete(instanceName);

        const backoffMs = 3000 * Math.pow(2, attempts - 1);  // 3s, 6s, 12s, 24s, 48s
        console.log(
            `🔄 Transient error (${statusCode}) — reconnecting ${instanceName} ` +
            `in ${backoffMs / 1000}s (attempt ${attempts}/${this.maxReconnectAttempts})`
        );

        await pool.query(
            `UPDATE wa_instances
             SET status = 'reconnecting', updated_at = CURRENT_TIMESTAMP
             WHERE instance_name = $1`,
            [instanceName]
        );

        setTimeout(() => {
            console.log(`🔄 Reconnecting ${instanceName}…`);
            this.createInstance(instanceName).catch(err =>
                console.error(`❌ Reconnection failed for ${instanceName}:`, err.message)
            );
        }, backoffMs);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Manual reset — called by admin "Generate QR" button
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Hard-reset:
     *  1. Logout + end socket
     *  2. Wipe session_data, phone, QR from DB
     *  3. Wait 3 s for WA servers to register the logout
     *  4. Create a new instance → QR appears within seconds
     */
    async resetInstance(instanceName) {
        console.log(`🔁 Manual reset: ${instanceName}`);

        const instance = this.instances.get(instanceName);
        if (instance?.socket) {
            try { await instance.socket.logout(); } catch (_) {}
            try { instance.socket.end(undefined); } catch (_) {}
        }
        this.instances.delete(instanceName);
        this.reconnectAttempts.delete(instanceName);

        await pool.query(
            `UPDATE wa_instances
             SET status          = 'disconnected',
                 session_data    = NULL,
                 phone_number    = NULL,
                 qr_code         = NULL,
                 disconnected_at = CURRENT_TIMESTAMP,
                 updated_at      = CURRENT_TIMESTAMP
             WHERE instance_name = $1`,
            [instanceName]
        );

        console.log(`🧹 ${instanceName} wiped — will start fresh in 3s`);

        // 3 s delay so WA servers register the logout before the new socket connects
        setTimeout(() => {
            console.log(`🆕 Starting fresh instance for ${instanceName}…`);
            this.createInstance(instanceName).catch(err =>
                console.error(`❌ Post-reset createInstance failed for ${instanceName}:`, err.message)
            );
        }, 3000);

        return {
            success: true,
            message: 'Instance reset. QR code will appear in the admin panel within 10 seconds — click "Refresh Status".'
        };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Incoming messages
    // ─────────────────────────────────────────────────────────────────────────

    async handleIncomingMessages(instanceName, messages, type) {
        try {
            // Log every call so we can see what's arriving
            console.log(`📨 messages.upsert: type="${type}", count=${messages.length}`);

            // 'notify' = new real-time message, 'append' = history/replay on reconnect
            // We only auto-reply to 'notify' but we capture both for the chat panel
            const shouldReply = (type === 'notify');

            const instRow = await pool.query(
                'SELECT id FROM wa_instances WHERE instance_name = $1',
                [instanceName]
            );
            if (instRow.rows.length === 0) return;
            const instanceId = instRow.rows[0].id;

            const whatsappAI = require('./whatsappAIService');

            for (const msg of messages) {
                // Log every message so we can debug what arrives
                console.log(`📨 msg: fromMe=${msg.key.fromMe} jid=${msg.key.remoteJid} keys=${msg.message ? Object.keys(msg.message).join(',') : 'null'}`);

                if (!msg.message) continue;
                if (msg.key.fromMe) continue;

                const remoteJid = msg.key.remoteJid || '';

                // Skip group messages
                if (remoteJid.endsWith('@g.us')) continue;

                // Skip broadcast/status messages
                if (remoteJid === 'status@broadcast') continue;

                // Skip @lid (linked device) JIDs — these are receipts to your own device, not customer messages
                if (remoteJid.endsWith('@lid')) {
                    console.log(`⏭️  SKIPPING @lid receipt: ${remoteJid}`);
                    continue;
                }

                console.log(`📱 ========== INCOMING MESSAGE DEBUG ==========`);
                console.log(`📱 remoteJid: ${remoteJid}`);
                console.log(`📱 participant: ${msg.key.participant || 'N/A'}`);
                console.log(`📱 fromMe: ${msg.key.fromMe}`);
                console.log(`📱 pushName: ${msg.pushName || 'Unknown'}`);

                // ── CRITICAL: Get our own number ──────────────────────────────
                const instance = this.instances.get(instanceName);
                const myRawId  = instance?.socket?.user?.id || '';   // "919328376558:76@s.whatsapp.net"
                const myPhone  = myRawId.split(':')[0].split('@')[0]; // "919328376558"
                console.log(`📱 My business phone: ${myPhone}`);

                // Extract phone from remoteJid.
                // remoteJid format: "919749412906@s.whatsapp.net"  → phone = "919749412906"
                // Strip everything before @ first, then remove any :deviceSuffix.
                let rawPhone = remoteJid.split('@')[0].split(':')[0];

                // Normalise to 12-digit Indian format (91 + 10 digits)
                let senderPhone = this._normalisePhone(rawPhone);

                console.log(`📱 rawPhone from JID: ${rawPhone}`);
                console.log(`📱 Normalised senderPhone: ${senderPhone}`);

                // ── CRITICAL GUARD: Never process our own number ──────────
                if (myPhone && senderPhone.slice(-10) === myPhone.slice(-10)) {
                    console.log(`⏭️  SKIPPING: remoteJid resolves to our own number (${senderPhone}) — not a customer`);
                    continue;
                }

                console.log(`✅ Customer message from: +${senderPhone} (not our number +${myPhone})`);

                // Extract message type and content — handle all common WhatsApp message types
                const messageType = Object.keys(msg.message)[0];
                let messageContent = '';

                if (messageType === 'conversation') {
                    messageContent = msg.message.conversation;
                } else if (messageType === 'extendedTextMessage') {
                    messageContent = msg.message.extendedTextMessage?.text || '';
                } else if (messageType === 'imageMessage') {
                    messageContent = msg.message.imageMessage?.caption || '[Image]';
                } else if (messageType === 'videoMessage') {
                    messageContent = msg.message.videoMessage?.caption || '[Video]';
                } else if (messageType === 'audioMessage') {
                    messageContent = '[Voice message]';
                } else if (messageType === 'documentMessage') {
                    messageContent = `[Document: ${msg.message.documentMessage?.fileName || 'file'}]`;
                } else if (messageType === 'stickerMessage') {
                    messageContent = '[Sticker]';
                } else if (messageType === 'reactionMessage') {
                    console.log(`⏭️  Skipping reaction`);
                    continue;
                } else if (messageType === 'protocolMessage') {
                    continue;
                } else if (messageType === 'ephemeralMessage') {
                    const inner = msg.message.ephemeralMessage?.message;
                    if (inner) {
                        const innerType = Object.keys(inner)[0];
                        if (innerType === 'conversation') messageContent = inner.conversation;
                        else if (innerType === 'extendedTextMessage') messageContent = inner.extendedTextMessage?.text || '';
                        else messageContent = `[${innerType}]`;
                    }
                } else {
                    messageContent = `[${messageType}]`;
                }

                console.log(`📩 messageType="${messageType}" content="${messageContent}" from=+${senderPhone}`);

                // Always save to DB so Live Chat panel shows the message
                try {
                    await pool.query(
                        `INSERT INTO wa_incoming_messages
                         (instance_id, sender_phone, sender_name, message_type,
                          message_content, whatsapp_message_id, received_at)
                         VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
                         ON CONFLICT (whatsapp_message_id) DO NOTHING`,
                        [instanceId, senderPhone, msg.pushName || 'Unknown',
                         messageType, messageContent, msg.key.id]
                    );
                } catch (dbErr) {
                    console.error(`❌ Failed to save incoming message:`, dbErr.message);
                }

                // ─────────────────────────────────────────────────────────
                // AI AUTO-REPLY — only for real-time messages (type=notify)
                // ─────────────────────────────────────────────────────────
                if (!shouldReply) {
                    console.log(`⏭️  type=append — saving to DB only, not auto-replying`);
                    continue;
                }

                if (messageContent && messageContent.trim().length > 0 && !messageContent.startsWith('[')) {
                    try {
                        // Process message with AI
                        const aiResult = await whatsappAI.processIncomingMessage(
                            senderPhone,
                            messageContent,
                            msg.pushName || 'Customer'
                        );

                        if (aiResult && aiResult.shouldReply && aiResult.response) {
                            // Add natural delay (2 seconds) to seem human-like
                            setTimeout(async () => {
                                try {
                                    console.log(`🤖 ========================================`);
                                    console.log(`🤖 AI REPLY ROUTING DEBUG:`);
                                    console.log(`🤖 Customer phone (senderPhone): ${senderPhone}`);
                                    console.log(`🤖 My business phone (myPhone): ${myPhone}`);
                                    console.log(`🤖 Will send reply to: ${senderPhone}`);
                                    console.log(`🤖 ========================================`);
                                    
                                    // CRITICAL: Store customer phone in variable BEFORE async call
                                    const customerPhoneNumber = senderPhone;
                                    
                                    console.log(`🤖 Sending AI reply to CUSTOMER: ${customerPhoneNumber}`);
                                    
                                    // Send auto-reply via WhatsApp TO CUSTOMER
                                    const reply = await this.sendMessage(
                                        instanceName,
                                        customerPhoneNumber,  // MUST BE CUSTOMER PHONE
                                        aiResult.response
                                    );

                                    // Log the AI reply in database with CUSTOMER phone
                                    await pool.query(
                                        `INSERT INTO wa_message_logs 
                                         (instance_id, recipient_phone, recipient_name, message_content, 
                                          message_type, status, whatsapp_message_id, sent_at, metadata)
                                         VALUES ($1, $2, $3, $4, 'ai_auto_reply', 'sent', $5, CURRENT_TIMESTAMP, $6)`,
                                        [
                                            instanceId,
                                            customerPhoneNumber,  // CUSTOMER phone, not myPhone
                                            msg.pushName || 'Unknown',
                                            aiResult.response,
                                            reply.messageId,
                                            JSON.stringify({
                                                intent: aiResult.intent,
                                                automated: true,
                                                timestamp: new Date().toISOString(),
                                                customerPhone: customerPhoneNumber,  // Log for verification
                                                myPhone: myPhone
                                            })
                                        ]
                                    );

                                    console.log(`✅ AI auto-reply sent to CUSTOMER ${customerPhoneNumber} (NOT to business ${myPhone})`);
                                } catch (replyError) {
                                    console.error(`❌ Failed to send AI reply: ${replyError.message}`);
                                    console.error(`❌ Was trying to send to: ${customerPhoneNumber}`);
                                }
                            }, whatsappAI.responseDelay);
                        }
                    } catch (aiError) {
                        console.error(`❌ AI processing error: ${aiError.message}`);
                        // Continue normal flow even if AI fails
                    }
                }
            }
        } catch (err) {
            console.error('Error handling incoming messages:', err);
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Message status updates
    // ─────────────────────────────────────────────────────────────────────────

    async handleMessageStatusUpdates(instanceName, updates) {
        try {
            for (const update of updates) {
                const msgId  = update.key.id;
                const status = update.update.status;
                let   field  = '';
                if (status === 3) field = 'delivered_at';
                if (status === 4) field = 'read_at';
                if (!field) continue;

                await pool.query(
                    `UPDATE wa_message_logs
                     SET status    = $1,
                         ${field}  = CURRENT_TIMESTAMP,
                         updated_at = CURRENT_TIMESTAMP
                     WHERE whatsapp_message_id = $2`,
                    [status === 3 ? 'delivered' : 'read', msgId]
                );
            }
        } catch (err) {
            console.error('Error handling message status updates:', err);
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Sending
    // ─────────────────────────────────────────────────────────────────────────

    async sendMessage(instanceName, recipientPhone, message, options = {}) {
        const instance = this.instances.get(instanceName);
        if (!instance || instance.state !== 'connected') {
            throw new Error('WhatsApp instance not connected');
        }

        console.log(`🔵 ===== sendMessage() called =====`);
        console.log(`🔵 Input recipientPhone: "${recipientPhone}"`);

        const phone = this.formatPhoneNumber(recipientPhone);
        console.log(`🔵 After formatPhoneNumber: "${phone}"`);

        // ── CRITICAL GUARD: Never send to our own number ──────────────────
        const myRawId = instance.socket?.user?.id || '';
        const myPhone = myRawId.split(':')[0].split('@')[0];
        
        console.log(`🔵 My WhatsApp number: "${myPhone}"`);
        console.log(`🔵 Recipient last 10: "${phone.slice(-10)}"`);
        console.log(`🔵 My last 10: "${myPhone.slice(-10)}"`);
        console.log(`🔵 Match? ${phone.slice(-10) === myPhone.slice(-10)}`);
        
        if (myPhone && phone.slice(-10) === myPhone.slice(-10)) {
            console.error(`🚫 BLOCKED: Refusing to send message to own number (${phone}). myPhone=${myPhone}`);
            throw new Error(`Cannot send message to own WhatsApp number (${phone}). Check the recipient phone.`);
        }

        const jid  = `${phone}@s.whatsapp.net`;
        console.log(`🔵 Final JID to send: "${jid}"`);
        console.log(`🔵 ===== SENDING TO CUSTOMER =====`);
        
        const payload = options && options.document
            ? {
                document: options.document,
                mimetype: options.mimetype || 'application/pdf',
                fileName: options.fileName || 'document.pdf',
                caption: options.caption !== undefined ? options.caption : (message || ''),
              }
            : { text: message, ...options };

        const sent = await instance.socket.sendMessage(jid, payload);
        this.messagesSentThisMinute++;

        console.log(`✅ Message sent successfully to ${jid}`);

        return {
            success:   true,
            messageId: sent.key.id,
            timestamp: sent.messageTimestamp
        };
    }

    queueDirectMessage(recipientPhone, message, options = {}, instanceName = 'default', meta = {}) {
        const item = {
            instanceName,
            recipientPhone,
            message,
            options,
            templateId: meta.templateId || null,
            messageType: meta.messageType || (options?.document ? 'invoice_pdf' : 'transactional'),
            metadata: meta,
            priority: 1,
        };
        this.messageQueue.push(item);
        this.messageQueue.sort((a, b) => a.priority - b.priority);
        return { success: true, queued: true, queuePosition: this.messageQueue.length };
    }

    async sendTemplateMessage(templateName, recipientPhone, variables = {}, instanceName = 'default') {
        const tmpl = await pool.query(
            'SELECT * FROM wa_message_templates WHERE template_name = $1 AND is_active = true',
            [templateName]
        );
        if (tmpl.rows.length === 0) throw new Error(`Template '${templateName}' not found`);

        const t = tmpl.rows[0];
        let body = t.message_body;
        for (const [k, v] of Object.entries(variables)) {
            body = body.replace(new RegExp(`{{${k}}}`, 'g'), v);
        }

        const item = {
            instanceName,
            recipientPhone,
            message:    body,
            templateId: t.id,
            messageType: t.template_type,
            metadata:   variables,
            priority:   t.category === 'transactional' ? 1 : 5
        };

        this.messageQueue.push(item);
        this.messageQueue.sort((a, b) => a.priority - b.priority);

        return { success: true, message: 'Message queued', queuePosition: this.messageQueue.length };
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Queue processor
    // ─────────────────────────────────────────────────────────────────────────

    async processQueue() {
        if (this.isProcessingQueue || this.messageQueue.length === 0) return;
        if (this.messagesSentThisMinute >= this.rateLimitPerMinute) return;

        // Skip entirely and silently if no instance is currently connected
        const hasConnected = [...this.instances.values()].some(i => i.state === 'connected');
        if (!hasConnected) return;

        this.isProcessingQueue = true;
        try {
            const batchSize = Math.min(
                5,
                this.rateLimitPerMinute - this.messagesSentThisMinute,
                this.messageQueue.length
            );
            const batch = this.messageQueue.splice(0, batchSize);

            for (const item of batch) {
                // Per-item connectivity check
                const inst = this.instances.get(item.instanceName);
                if (!inst || inst.state !== 'connected') {
                    this.messageQueue.unshift(item);  // back to front, retry next tick
                    continue;
                }

                try {
                    const instRow = await pool.query(
                        'SELECT id FROM wa_instances WHERE instance_name = $1',
                        [item.instanceName]
                    );
                    if (instRow.rows.length === 0) continue;
                    const instanceId = instRow.rows[0].id;

                    const logResult = await pool.query(
                        `INSERT INTO wa_message_logs
                         (instance_id, template_id, message_type, recipient_phone,
                          message_content, status, metadata)
                         VALUES ($1, $2, $3, $4, $5, 'pending', $6)
                         RETURNING id`,
                        [instanceId, item.templateId, item.messageType,
                         item.recipientPhone, item.message,
                         JSON.stringify(item.metadata || {})]
                    );
                    const logId = logResult.rows[0].id;

                    const result = await this.sendMessage(
                        item.instanceName, item.recipientPhone, item.message, item.options || {}
                    );

                    await pool.query(
                        `UPDATE wa_message_logs
                         SET status              = 'sent',
                             whatsapp_message_id = $1,
                             sent_at             = CURRENT_TIMESTAMP,
                             updated_at          = CURRENT_TIMESTAMP
                         WHERE id = $2`,
                        [result.messageId, logId]
                    );

                    console.log(`✅ WhatsApp sent to ${item.recipientPhone}`);
                    await delay(1000);

                } catch (err) {
                    const retryCount  = (item.retryCount || 0) + 1;
                    item.retryCount   = retryCount;

                    if (retryCount <= 3) {
                        console.warn(`⚠️ Queue retry ${retryCount}/3 for ${item.recipientPhone}: ${err.message}`);
                        this.messageQueue.push(item);
                    } else {
                        console.error(`❌ Permanently failed after 3 retries (${item.recipientPhone}): ${err.message}`);
                        await pool.query(
                            `UPDATE wa_message_logs
                             SET status        = 'failed',
                                 error_message = $1,
                                 failed_at     = CURRENT_TIMESTAMP,
                                 retry_count   = retry_count + 1,
                                 updated_at    = CURRENT_TIMESTAMP
                             WHERE recipient_phone = $2 AND status = 'pending'`,
                            [err.message, item.recipientPhone]
                        ).catch(() => {});
                    }
                }
            }
        } catch (err) {
            console.error('Queue processing error:', err);
        } finally {
            this.isProcessingQueue = false;
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Status / info
    // ─────────────────────────────────────────────────────────────────────────

    async getInstanceStatus(instanceName) {
        const instance = this.instances.get(instanceName);
        const dbResult = await pool.query(
            'SELECT * FROM wa_instances WHERE instance_name = $1',
            [instanceName]
        );

        if (dbResult.rows.length === 0) {
            return { success: false, message: 'Instance not found' };
        }

        const row = dbResult.rows[0];
        return {
            success: true,
            instance: {
                name:              instanceName,
                status:            instance?.state || row.status,
                phoneNumber:       instance?.phoneNumber || row.phone_number,
                qrCode:            instance?.qr || row.qr_code,
                connectedAt:       row.connected_at,
                isActive:          !!instance,
                lastError:         instance?.lastError || null
            }
        };
    }

    async disconnectInstance(instanceName) {
        try {
            const instance = this.instances.get(instanceName);
            if (instance?.socket) {
                try { await instance.socket.logout(); } catch (_) {}
                try { instance.socket.end(undefined);  } catch (_) {}
            }
            this.instances.delete(instanceName);
            this.reconnectAttempts.delete(instanceName);

            await pool.query(
                `UPDATE wa_instances
                 SET status          = 'disconnected',
                     session_data    = NULL,
                     phone_number    = NULL,
                     qr_code         = NULL,
                     disconnected_at = CURRENT_TIMESTAMP,
                     updated_at      = CURRENT_TIMESTAMP
                 WHERE instance_name = $1`,
                [instanceName]
            );

            return { success: true, message: 'Instance disconnected' };
        } catch (err) {
            console.error('Error disconnecting instance:', err);
            return { success: false, message: err.message };
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Utilities
    // ─────────────────────────────────────────────────────────────────────────

    /**
     * Normalise any phone string to 12-digit Indian format (91 + 10 digits).
     * Handles:
     *   "919749412906"       (12 digits) → "919749412906"
     *   "9749412906"         (10 digits) → "919749412906"
     *   "111939749412906"    (15 digits) → "919749412906"
     *   "919328376558:76"    (with device suffix) → strip suffix first → "919328376558"
     */
    _normalisePhone(raw) {
        // Strip device suffix (e.g. ":76") before cleaning
        const stripped = String(raw).split(':')[0];
        let digits = stripped.replace(/\D/g, '');

        if (digits.length === 10) {
            return '91' + digits;
        }
        if (digits.length === 12 && digits.startsWith('91')) {
            return digits;
        }
        if (digits.length > 12) {
            // e.g. 15-digit "111939749412906" — take last 10 and add 91
            const last10 = digits.slice(-10);
            return '91' + last10;
        }
        if (digits.length > 10) {
            // 11-digit or 13-digit — take last 10 and add 91
            const last10 = digits.slice(-10);
            return '91' + last10;
        }

        // Shorter than 10 — return as-is (will likely fail the guard, which is intentional)
        return digits;
    }

    formatPhoneNumber(phone) {
        const result = this._normalisePhone(phone);
        console.log(`📱 formatPhoneNumber: "${phone}" → "${result}"`);
        return result;
    }

    /**
     * Get the default connected instance name.
     * Returns the first connected instance name, or null if none are connected.
     */
    getDefaultInstance() {
        // Check env-configured default first
        const envDefault = process.env.WA_DEFAULT_INSTANCE || 'default';
        const envInst = this.instances.get(envDefault);
        if (envInst && envInst.state === 'connected') {
            return envDefault;
        }

        // Fall back to any connected instance
        for (const [name, instance] of this.instances.entries()) {
            if (instance.state === 'connected') {
                console.log(`📱 Using connected instance: ${name}`);
                return name;
            }
        }

        console.warn('⚠️  No connected WhatsApp instance found');
        return null;
    }

    /**
     * Returns true if the service is initialized and at least one instance is connected.
     */
    isReady() {
        if (!this.initialized) return false;
        for (const instance of this.instances.values()) {
            if (instance.state === 'connected') return true;
        }
        return false;
    }
}

// Singleton
const whatsappService = new WhatsAppService();
module.exports = whatsappService;