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

    // Write to DB
    const writeData = async (data, file) => {
        keys[file] = data;
        await saveState();
    };

    // Remove from DB
    const removeData = async (file) => {
        delete keys[file];
        await saveState();
    };

    // Read from memory
    const readData = async (file) => {
        return keys[file] || null;
    };

    // Save complete state
    const saveState = async () => {
        try {
            const payload = serialize({ creds, keys });
            await pool.query(
                `UPDATE wa_instances SET session_data = $1, updated_at = CURRENT_TIMESTAMP
                 WHERE instance_name = $2`,
                [payload, instanceName]
            );
            console.log(`💾 [${instanceName}] Saved to DB: ${Object.keys(keys).length} keys`);
        } catch (err) {
            console.error(`❌ [${instanceName}] Save error:`, err.message);
        }
    };

    // Save credentials
    const saveCreds = async () => {
        await saveState();
    };

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    console.log(`🔍 [${instanceName}] keys.get(${type}, [${ids.join(', ')}])`);
                    const data = {};
                    await Promise.all(
                        ids.map(async (id) => {
                            let value = await readData(`${type}-${id}.json`);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            data[id] = value;
                        })
                    );
                    console.log(`✅ [${instanceName}] keys.get() returned ${Object.keys(data).filter(k => data[k]).length} keys`);
                    return data;
                },
                set: async (data) => {
                    console.log(`🔑 [${instanceName}] keys.set() START with categories: ${Object.keys(data).join(', ')}`);
                    const tasks = [];
                    let count = 0;
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const file = `${category}-${id}.json`;
                            tasks.push(value ? writeData(value, file) : removeData(file));
                            if (value) count++;
                        }
                    }
                    await Promise.all(tasks);
                    console.log(`✅ [${instanceName}] keys.set() completed: saved ${count} keys, total now: ${Object.keys(keys).length}`);
                }
            }
        },
        saveCreds
    };
}

module.exports = { useDatabaseAuthState };
