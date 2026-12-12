/**
 * Quick test: Can Baileys 7.x create a socket with crypto fallback?
 */

// Apply patch FIRST
require('./patches/apply-baileys-patches');

const makeWASocket = require('@whiskeysockets/baileys').default;
const { DisconnectReason, Browsers, initAuthCreds } = require('@whiskeysockets/baileys');
const pino = require('pino');

console.log('Testing Baileys 7.0.0-rc14...');

try {
    // Create minimal auth state
    const authState = {
        creds: initAuthCreds(),
        keys: {
            get: async () => ({}),
            set: async () => {}
        }
    };

    const sock = makeWASocket({
        // Try a VERY recent WhatsApp Web version (December 2024)
        version: [2, 3000, 1046643169],
        printQRInTerminal: false,
        // Try exact WhatsApp Web browser string
        browser: ['Chrome', 'Desktop', '120.0.6099.129'],
        logger: pino({ level: 'info' }),  // Show info logs
        auth: authState,
        // Ensure we're using the right WebSocket URL
        waWebSocketUrl: 'wss://web.whatsapp.com/ws/chat',
        // Try marking as a real browser
        markOnlineOnConnect: true
    });

    console.log('✅ Socket created successfully!');
    console.log(`Socket methods: ${Object.keys(sock).slice(0, 10).join(', ')}...`);
    console.log(`Has ev: ${!!sock.ev}`);
    
    // Try to listen to connection.update
    sock.ev.on('connection.update', (update) => {
        console.log('connection.update:', JSON.stringify(update, null, 2));
        if (update.lastDisconnect?.error?.output) {
            console.log('Error output:', update.lastDisconnect.error.output);
        }
        if (update.connection === 'close') {
            process.exit(0);
        }
    });

    // Let it run for 5 seconds
    setTimeout(() => {
        console.log('Test complete!');
        try { sock.end(); } catch(e) {}
        process.exit(0);
    }, 5000);

} catch (err) {
    console.error('❌ Failed to create socket:', err.message);
    console.error(err.stack);
    process.exit(1);
}
