/**
 * Apply runtime patches to Baileys to fix Rust bridge dependency
 * 
 * This patches Module.prototype.require to intercept whatsapp-rust-bridge
 * imports and provide pure JS fallbacks.
 */

const Module = require('module');
const originalRequire = Module.prototype.require;

// Our pure JS fallback implementations
let cryptoFallback;
try {
    cryptoFallback = require('./baileys-crypto-fallback');
} catch (err) {
    console.error('❌ [PATCH] Failed to load crypto fallback:', err.message);
    throw err;
}

let patchApplied = false;

Module.prototype.require = function(id) {
    // Intercept whatsapp-rust-bridge imports and provide fallback
    if (id === 'whatsapp-rust-bridge') {
        if (!patchApplied) {
            console.log('⚡ [PATCH] whatsapp-rust-bridge import intercepted, using pure JS crypto fallback');
            patchApplied = true;
        }
        return cryptoFallback;
    }
    
    return originalRequire.apply(this, arguments);
};

console.log('✅ [PATCH] Baileys crypto fallback patch applied successfully');

module.exports = { applied: true };
