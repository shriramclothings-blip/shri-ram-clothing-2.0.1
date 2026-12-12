/**
 * Baileys 7.x crypto fallback for when whatsapp-rust-bridge fails to load
 * 
 * On Linux environments (like Render), the Rust native bridge may fail to compile/load.
 * This provides pure JS fallbacks using Node.js built-in crypto module.
 */

const crypto = require('crypto');

/**
 * HKDF (HMAC-based Key Derivation Function) - RFC 5869
 * Pure JS implementation using Node.js crypto.hkdfSync
 */
function hkdf(buffer, expandedLength, info) {
    try {
        console.log(`🔐 [CRYPTO FALLBACK] hkdf called: buffer=${buffer?.length}B, expand=${expandedLength}, salt=${info?.salt?.length || 0}B, info=${info?.info?.length || 0}B`);
        
        const salt = info?.salt || Buffer.alloc(0);
        const infoBuffer = typeof info?.info === 'string' ? Buffer.from(info.info) : (info?.info || Buffer.alloc(0));
        
        const result = crypto.hkdfSync(
            'sha256',
            buffer,
            salt,
            infoBuffer,
            expandedLength
        );
        
        console.log(`✅ [CRYPTO FALLBACK] hkdf succeeded: output=${result.length}B`);
        return Buffer.from(result);
    } catch (err) {
        console.error(`❌ [CRYPTO FALLBACK] hkdf FAILED:`, err.message);
        console.error(`Stack:`, err.stack);
        throw err;
    }
}

/**
 * MD5 hash
 */
function md5(buffer) {
    try {
        console.log(`🔐 [CRYPTO FALLBACK] md5 called: buffer=${buffer?.length}B`);
        const result = crypto.createHash('md5').update(buffer).digest();
        console.log(`✅ [CRYPTO FALLBACK] md5 succeeded: output=${result.length}B`);
        return result;
    } catch (err) {
        console.error(`❌ [CRYPTO FALLBACK] md5 FAILED:`, err.message);
        throw err;
    }
}

module.exports = { hkdf, md5 };
