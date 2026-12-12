/**
 * CLI Helper Scripts
 * Run directly from command line
 */

const WhatsAppAPI = require('../index');

// Get command line arguments
const command = process.argv[2];
const phone = process.argv[3];
const arg1 = process.argv[4];
const arg2 = process.argv[5];

const wa = new WhatsAppAPI();

async function main() {
  try {
    switch(command) {
      case 'send':
        // node send-helpers.js send 7984626447 "Your message here"
        const result = await wa.quickSend(phone, arg1);
        console.log('✅ Message sent:', result);
        break;
        
      case 'otp':
        // node send-helpers.js otp 7984626447 123456
        const otpResult = await wa.sendOTP(phone, arg1);
        console.log('✅ OTP sent:', otpResult);
        break;
        
      case 'order':
        // node send-helpers.js order 7984626447 ORD-001 2999
        const orderResult = await wa.sendOrderConfirmation(phone, {
          orderId: arg1,
          amount: arg2
        });
        console.log('✅ Order confirmation sent:', orderResult);
        break;
        
      case 'status':
        // node send-helpers.js status
        const status = await wa.getInstanceStatus();
        console.log('📱 WhatsApp Status:');
        console.log('  Status:', status.instance?.status);
        console.log('  Phone:', status.instance?.phoneNumber || 'Not connected');
        console.log('  Connected at:', status.instance?.connectedAt || 'N/A');
        break;
        
      case 'qr':
        // node send-helpers.js qr
        const qr = await wa.getQRCode();
        if (qr) {
          console.log('📱 QR Code generated!');
          console.log('Scan this with WhatsApp:');
          console.log(qr);
        } else {
          console.log('✅ Already connected!');
        }
        break;
        
      default:
        console.log(`
╔══════════════════════════════════════════════════════════════╗
║               WhatsApp API Helper Commands                   ║
╚══════════════════════════════════════════════════════════════╝

Usage:
  node send-helpers.js <command> [arguments]

Commands:

  send <phone> <message>
    Send a simple message
    Example: node send-helpers.js send 7984626447 "Hello!"

  otp <phone> <otp-code>
    Send an OTP
    Example: node send-helpers.js otp 7984626447 123456

  order <phone> <order-id> <amount>
    Send order confirmation
    Example: node send-helpers.js order 7984626447 ORD-001 2999

  status
    Check WhatsApp connection status
    Example: node send-helpers.js status

  qr
    Get QR code for WhatsApp connection
    Example: node send-helpers.js qr

        `);
    }
  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  }
}

main();
