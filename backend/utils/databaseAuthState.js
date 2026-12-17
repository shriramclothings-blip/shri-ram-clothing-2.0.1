/**
 * Database-backed Auth State for Baileys 6.7.7
 *
 * Stores WhatsApp session in PostgreSQL (wa_instances.session_data JSONB)
 * instead of the filesystem so sessions survive Render/container restarts.
 */

const {
    initAuthCreds,
    BufferJSON,
    proto
} = require('@whiskeysockets/baileys');
const { pool } = require('../config/db');

// ─── serialization ────────────────────────────────────────────────────────────

function serialize(obj) {
    // Convert Buffer / Uint8Array → { type:'Buffer', data:'<base64>' }
    return JSON.parse(JSON.stringify(obj, BufferJSON.replacer));
}

function deserialize(obj) {
    if (!obj) return null;
    try {
        // pg returns JSONB as a JS object (already parsed), so we re-stringify
        // first so JSON.parse can run with BufferJSON.reviver.
        const str = typeof obj === 'string' ? obj : JSON.stringify(obj);
        return JSON.parse(str, BufferJSON.reviver);
    } catch (e) {
        console.error('[databaseAuthState] deserialize failed:', e.message);
        return null;
    }
}

// ─── main ─────────────────────────────────────────────────────────────────────

async function useDatabaseAuthState(instanceName) {
    console.log(`🔑 [${instanceName}] Loading auth state from database...`);

    let creds;
    let keys = {};

    // Load saved session from DB
    try {
        const { rows } = await pool.query(
            'SELECT session_data FROM wa_instances WHERE instance_name = $1',
            [instanceName]
        );

        if (rows.length && rows[0].session_data) {
            const saved = deserialize(rows[0].session_data);
            if (saved?.creds) {
                creds = saved.creds;
                keys = saved.keys || {};
                console.log(`✅ [${instanceName}] Session loaded: ${Object.keys(keys).length} keys`);
            } else {
                console.log(`🆕 [${instanceName}] Invalid session data — creating fresh credentials`);
                creds = initAuthCreds();
            }
        } else {
            console.log(`🆕 [${instanceName}] No session — creating fresh credentials`);
            creds = initAuthCreds();
        }
    } catch (err) {
        console.error(`❌ [${instanceName}] Load session error:`, err.message);
        creds = initAuthCreds();
    }

    // Single-flight serialized & debounced DB persistence so concurrent keys.set() batches
    // NEVER execute overlapping out-of-order SQL UPDATEs against Neon PostgreSQL.
    let saveChain = Promise.resolve();
    let dirtyTimer = null;
    let dirtyResolvers = [];

    const executeDbWrite = () => {
        saveChain = saveChain.then(async () => {
            try {
                const payload = serialize({ creds, keys });
                await pool.query(
                    `UPDATE wa_instances SET session_data = $1, updated_at = CURRENT_TIMESTAMP
                     WHERE instance_name = $2`,
                    [payload, instanceName]
                );
            } catch (err) {
                console.error(`❌ [${instanceName}] Save error:`, err.message);
            }
        });
        return saveChain;
    };

    const scheduleSave = () => new Promise((resolve) => {
        dirtyResolvers.push(resolve);
        if (dirtyTimer) return;
        dirtyTimer = setTimeout(async () => {
            dirtyTimer = null;
            const waiters = dirtyResolvers.splice(0, dirtyResolvers.length);
            await executeDbWrite();
            waiters.forEach((fn) => fn());
        }, 120);
    });

    const saveCreds = async () => {
        if (dirtyTimer) {
            clearTimeout(dirtyTimer);
            dirtyTimer = null;
            const waiters = dirtyResolvers.splice(0, dirtyResolvers.length);
            await executeDbWrite();
            waiters.forEach((fn) => fn());
            return;
        }
        await executeDbWrite();
    };

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    for (const id of ids) {
                        let value = keys[`${type}-${id}.json`] || null;
                        if (type === 'app-state-sync-key' && value) {
                            value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        data[id] = value;
                    }
                    return data;
                },
                set: async (data) => {
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const file = `${category}-${id}.json`;
                            if (value) keys[file] = value;
                            else delete keys[file];
                        }
                    }
                    await scheduleSave();
                }
            }
        },
        saveCreds
    };
}

module.exports = { useDatabaseAuthState };
