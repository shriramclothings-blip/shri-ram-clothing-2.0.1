/**
 * Complete local test of WhatsApp connection flow
 * Tests: QR generation → scan → pairing → key storage
 */

console.log('🧪 Starting complete WhatsApp flow test...\n');

// Apply patches first
require('./patches/apply-baileys-patches');

const makeWASocket = require('@whiskeysockets/baileys').default;
const { initAuthCreds, BufferJSON, proto } = require('@whiskeysockets/baileys');
const pino = require('pino');
const qrcode = require('qrcode-terminal');

// Mock database storage
let storedKeys = {};
let storedCreds = null;

// Simulate database auth state
function createMockAuthState() {
    let creds = storedCreds || initAuthCreds();
    let keys = { ...storedKeys };

    const writeData = async (data, file) => {
        keys[file] = data;
        storedKeys = keys;
        console.log(`  💾 writeData(${file})`);
    };

    const removeData = async (file) => {
        delete keys[file];
        storedKeys = keys;
        console.log(`  🗑️  removeData(${file})`);
    };

    const readData = async (file) => {
        return keys[file] || null;
    };

    const saveState = async () => {
        storedCreds = creds;
        storedKeys = keys;
        console.log(`  ✅ State saved: ${Object.keys(keys).length} keys total`);
    };

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    console.log(`  🔍 keys.get(${type}, [${ids.join(', ')}])`);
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
                    console.log(`  ✅ keys.get() returned ${Object.keys(data).filter(k => data[k]).length} keys`);
                    return data;
                },
                set: async (data) => {
                    const categories = Object.keys(data);
                    console.log(`  🔑 keys.set() with categories: ${categories.join(', ')}`);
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
                    console.log(`  ✅ keys.set() saved ${count} keys, total: ${Object.keys(keys).length}`);
                }
            }
        },
        saveCreds: async () => {
            await saveState();
        }
    };
}

async function testWhatsAppFlow() {
    console.log('📱 Creating WhatsApp socket...\n');

    const { state, saveCreds } = createMockAuthState();

    const sock = makeWASocket({
        version: [2, 3000, 1046643169],
        auth: state,
        browser: ['TestBot', 'Chrome', '120.0'],
        printQRInTerminal: false,
        logger: pino({ level: 'fatal' })
    });

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect, qr } = update;

        console.log(`\n🔔 Connection Update:`);
        console.log(`   connection: ${connection}`);
        console.log(`   hasQR: ${!!qr}`);
        console.log(`   hasError: ${!!lastDisconnect?.error}`);

        if (qr) {
            console.log('\n📱 QR CODE GENERATED:\n');
            qrcode.generate(qr, { small: true });
            console.log('\n👆 Scan this QR code with WhatsApp on your phone\n');
            console.log('⏳ Waiting for scan...\n');
        }

        if (connection === 'open') {
            console.log('\n✅✅✅ CONNECTED SUCCESSFULLY! ✅✅✅\n');
            console.log(`📱 Phone: ${state.creds.me?.id || 'unknown'}`);
            console.log(`🔑 Keys stored: ${Object.keys(storedKeys).length}`);
            
            // Test complete
            setTimeout(() => {
                console.log('\n✅ Test completed successfully!');
                console.log('\nFinal state:');
                console.log(`  - Credentials: ${Object.keys(state.creds).length} fields`);
                console.log(`  - Keys: ${Object.keys(storedKeys).length} stored`);
                console.log(`  - Phone: ${state.creds.me?.id || 'not set'}`);
                
                process.exit(0);
            }, 2000);
        }

        if (connection === 'close') {
            const statusCode = lastDisconnect?.error?.output?.statusCode;
            console.log(`\n❌ Connection closed: ${statusCode}`);
            console.log(`   Error: ${lastDisconnect?.error?.message || 'unknown'}`);
            
            if (statusCode === 515) {
                console.log('\n⚠️  515 ERROR DETECTED - Keys were not saved properly!\n');
                console.log('Stored keys:', Object.keys(storedKeys));
            }
            
            process.exit(1);
        }
    });

    sock.ev.on('creds.update', async () => {
        console.log('\n🔐 Credentials updated, saving...');
        await saveCreds();
    });

    // Keep process alive
    console.log('⏳ Socket created, waiting for QR code...\n');
}

// Run test
testWhatsAppFlow().catch(err => {
    console.error('\n❌ Test failed:', err.message);
    console.error(err.stack);
    process.exit(1);
});
