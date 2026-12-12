/**
 * Test that the crypto fallback patch works
 */

console.log('Testing crypto fallback patch...\n');

// Apply patch
require('./patches/apply-baileys-patches');

// Try to load whatsapp-rust-bridge (should get our fallback)
const crypto = require('whatsapp-rust-bridge');

console.log('crypto.hkdf:', typeof crypto.hkdf);
console.log('crypto.md5:', typeof crypto.md5);

if (typeof crypto.hkdf !== 'function') {
    console.error('❌ hkdf is not a function!');
    process.exit(1);
}

if (typeof crypto.md5 !== 'function') {
    console.error('❌ md5 is not a function!');
    process.exit(1);
}

// Test hkdf
try {
    const result = crypto.hkdf(Buffer.from('test'), 32, { salt: Buffer.alloc(0), info: '' });
    console.log('✅ hkdf works, output length:', result.length);
} catch (err) {
    console.error('❌ hkdf failed:', err.message);
    process.exit(1);
}

// Test md5
try {
    const result = crypto.md5(Buffer.from('test'));
    console.log('✅ md5 works, output length:', result.length);
} catch (err) {
    console.error('❌ md5 failed:', err.message);
    process.exit(1);
}

console.log('\n✅ All tests passed!');
