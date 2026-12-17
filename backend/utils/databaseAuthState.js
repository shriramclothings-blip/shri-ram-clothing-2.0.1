/**
 * Database-backed Auth State for @whiskeysockets/baileys@7.2.3
 *
 * Stores WhatsApp credentials & Signal/LID/AppState keys in PostgreSQL
 * (wa_instances.session_data JSONB) using single-flight serialized writes
 * so sessions survive Render container restarts without key corruption.
 */

const { getBaileys } = require('./baileysLoader');
const { pool } = require('../config/db');

const TYPES_WITH_PREFIX_COLLISIONS = ['sender-key', 'sender-key-memory'];

function serialize(obj, BufferJSON) {
    return JSON.parse(JSON.stringify(obj, BufferJSON.replacer));
}

function deserialize(obj, BufferJSON) {
    if (!obj) return null;
    try {
        const str = typeof obj === 'string' ? obj : JSON.stringify(obj);
        return JSON.parse(str, BufferJSON.reviver);
    } catch (e) {
        console.error('[databaseAuthState] deserialize failed:', e.message);
        return null;
    }
}

async function useDatabaseAuthState(instanceName) {
    const { initAuthCreds, BufferJSON, proto } = await getBaileys();
    console.log(`🔑 [${instanceName}] Loading auth state from database...`);

    let creds;
    let keys = {};

    try {
        const { rows } = await pool.query(
            'SELECT session_data FROM wa_instances WHERE instance_name = $1',
            [instanceName]
        );

        if (rows.length && rows[0].session_data) {
            const saved = deserialize(rows[0].session_data, BufferJSON);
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

    // Single-flight serialized & debounced DB persistence so concurrent keys.set()
    // batches never overwrite one another in PostgreSQL.
    let saveChain = Promise.resolve();
    let dirtyTimer = null;
    let dirtyResolvers = [];

    const executeDbWrite = () => {
        saveChain = saveChain.then(async () => {
            try {
                const payload = serialize({ creds, keys }, BufferJSON);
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

    function* iterateKeysForType(type) {
        const prefix = `${type}-`;
        const longerPrefixes = TYPES_WITH_PREFIX_COLLISIONS
            .filter((other) => other !== type && other.startsWith(`${type}-`))
            .map((other) => `${other}-`);

        for (const storageKey of Object.keys(keys)) {
            if (!storageKey.startsWith(prefix) || !storageKey.endsWith('.json')) continue;
            if (longerPrefixes.some((lp) => storageKey.startsWith(lp))) continue;
            const rawId = storageKey.slice(prefix.length, -'.json'.length);
            yield { id: rawId, storageKey };
        }
    }

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    for (const id of ids) {
                        let value = keys[`${type}-${id}.json`] ?? null;
                        if (type === 'app-state-sync-key' && value && proto?.Message?.AppStateSyncKeyData?.fromObject) {
                            value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        if (value !== null && value !== undefined) {
                            data[id] = value;
                        }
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
                },
                clear: async () => {
                    keys = {};
                    await scheduleSave();
                },
                list: async function* (type) {
                    for (const entry of iterateKeysForType(type)) {
                        let value = keys[entry.storageKey];
                        if (type === 'app-state-sync-key' && value && proto?.Message?.AppStateSyncKeyData?.fromObject) {
                            value = proto.Message.AppStateSyncKeyData.fromObject(value);
                        }
                        if (value !== null && value !== undefined) {
                            yield [entry.id, value];
                        }
                    }
                },
                listIds: async function* (type) {
                    for (const entry of iterateKeysForType(type)) {
                        yield entry.id;
                    }
                },
            },
        },
        saveCreds,
    };
}

module.exports = { useDatabaseAuthState };
