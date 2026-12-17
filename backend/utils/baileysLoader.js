'use strict';

let _baileysPromise = null;

/**
 * Dynamically load ESM-only @whiskeysockets/baileys@7.2.3 cleanly from CommonJS
 * across Node 20 (Electron 33), Node 24, and Node 26 (Render).
 */
async function getBaileys() {
    if (!_baileysPromise) {
        _baileysPromise = import('@whiskeysockets/baileys').then((mod) => ({
            makeWASocket: mod.makeWASocket || mod.default,
            DisconnectReason: mod.DisconnectReason,
            Browsers: mod.Browsers,
            delay: mod.delay,
            fetchLatestBaileysVersion: mod.fetchLatestBaileysVersion,
            initAuthCreds: mod.initAuthCreds,
            BufferJSON: mod.BufferJSON,
            proto: mod.proto,
            makeCacheableSignalKeyStore: mod.makeCacheableSignalKeyStore,
            jidNormalizedUser: mod.jidNormalizedUser,
            isPnUser: mod.isPnUser,
            useMultiFileAuthState: mod.useMultiFileAuthState,
        }));
    }
    return _baileysPromise;
}

module.exports = { getBaileys };
