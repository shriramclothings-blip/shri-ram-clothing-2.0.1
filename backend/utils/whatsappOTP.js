/**
 * WhatsApp OTP Service
 * Send OTP via WhatsApp for authentication
 */

const { pool } = require('../config/db');
const { getActiveBrand } = require('../services/tenantBrandContext');

/**
 * Generate 6-digit OTP
 */
function generateOTP() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}

/**
 * Send OTP via WhatsApp
 * @param {string} phone - Phone number with country code (e.g., +919876543210)
 * @param {string} purpose - 'password_reset' | 'login' | 'registration'
 */
async function sendWhatsAppOTP(phone, purpose = 'password_reset', brandOverride = null) {
    try {
        console.log(`📱 [WhatsApp OTP] Starting OTP send process for ${phone}, purpose: ${purpose}`);
        
        // Lazy load WhatsApp service (avoid blocking server startup)
        const whatsappService = require('../services/whatsappService');
        
        // Check if WhatsApp service is initialized
        if (!whatsappService || !whatsappService.initialized) {
            console.error('❌ WhatsApp service not initialized');
            return {
                success: false,
                message: 'WhatsApp service is not available. Please contact support.'
            };
        }

        // Check if service is ready (has at least one connected instance)
        if (!whatsappService.isReady()) {
            console.error('❌ No WhatsApp instance is connected');
            return {
                success: false,
                message: 'WhatsApp is not connected. Please try again later or contact support.'
            };
        }

        // Get the default connected instance name
        const instanceName = whatsappService.getDefaultInstance();
        if (!instanceName) {
            console.error('❌ No WhatsApp instance available');
            return {
                success: false,
                message: 'WhatsApp is not connected. Please try again later or contact support.'
            };
        }

        console.log(`📊 Using WhatsApp instance: ${instanceName}`);

        // Generate OTP
        const otp = generateOTP();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

        console.log(`🔐 Generated OTP: ${otp} for ${phone}`);

        // Store OTP in database FIRST (before sending)
        try {
            await pool.query(
                `INSERT INTO otp_codes (phone_number, otp_code, purpose, expires_at)
                 VALUES ($1, $2, $3, $4)
                 ON CONFLICT (phone_number, purpose) 
                 DO UPDATE SET otp_code = $2, expires_at = $4, created_at = CURRENT_TIMESTAMP, attempts = 0`,
                [phone, otp, purpose, expiresAt]
            );
            console.log(`💾 OTP stored in database for ${phone}`);
        } catch (dbError) {
            console.error('❌ Failed to store OTP in database:', dbError);
            return {
                success: false,
                message: 'Failed to generate OTP. Please try again.'
            };
        }

        // Prepare WhatsApp message based on purpose (tenant-branded)
        const activeBrand = brandOverride || getActiveBrand();
        const brandName = activeBrand?.shortName || 'Shri Ram Clothings';
        const brandTagline = activeBrand?.tagline || 'Style | Comfort | Confidence';
        let message = '';
        
        switch (purpose) {
            case 'password_reset':
                message = `🔐 *${brandName} - Password Reset*

Your OTP for password reset is:

*${otp}*

⏰ Valid for 10 minutes
🔒 Do not share this code with anyone

If you didn't request this, please ignore this message.

*${brandName}* - Secure Shopping ✨`;
                break;

            case 'login':
                message = `🔐 *${brandName} - Login Verification*

Your login OTP is:

*${otp}*

⏰ Valid for 10 minutes
🔒 Keep this code confidential

*${brandName}* 🛍️`;
                break;

            case 'registration':
                message = `👋 *Welcome to ${brandName}!*

Your verification OTP is:

*${otp}*

⏰ Valid for 10 minutes

Complete your registration and start shopping! 🛍️

*${brandName}* - ${brandTagline} ✨`;
                break;

            default:
                message = `🔐 *${brandName}*

Your OTP is: *${otp}*

Valid for 10 minutes.

*${brandName}* ✨`;
        }

        console.log(`📤 Attempting to send WhatsApp message to ${phone}...`);

        // Send via WhatsApp with retry logic
        let result;
        let retryCount = 0;
        const maxRetries = 2;

        while (retryCount <= maxRetries) {
            try {
                // sendMessage(instanceName, recipientPhone, message, options)
                result = await whatsappService.sendMessage(instanceName, phone, message);
                
                if (result && result.success) {
                    console.log(`✅ WhatsApp OTP sent successfully to ${phone} for ${purpose}`);
                    return {
                        success: true,
                        message: 'OTP sent successfully via WhatsApp'
                    };
                } else {
                    throw new Error(result?.message || 'Unknown error from WhatsApp service');
                }
            } catch (sendError) {
                retryCount++;
                console.error(`❌ Attempt ${retryCount}/${maxRetries + 1} failed:`, sendError.message);
                
                if (retryCount > maxRetries) {
                    throw sendError;
                }
                
                // Wait before retry (exponential backoff)
                await new Promise(resolve => setTimeout(resolve, 1000 * retryCount));
            }
        }

        throw new Error('Failed to send WhatsApp message after retries');

    } catch (error) {
        console.error('❌ Error sending WhatsApp OTP:', error);
        console.error('Stack trace:', error.stack);
        return {
            success: false,
            message: 'Failed to send OTP via WhatsApp. Please try again or contact support.',
            error: error.message
        };
    }
}

/**
 * Verify OTP
 * @param {string} phone - Phone number
 * @param {string} otp - OTP code to verify
 * @param {string} purpose - Purpose of OTP
 */
async function verifyWhatsAppOTP(phone, otp, purpose = 'password_reset') {
    try {
        // Get OTP from database
        const result = await pool.query(
            `SELECT * FROM otp_codes 
             WHERE phone_number = $1 AND purpose = $2 AND otp_code = $3
             ORDER BY created_at DESC LIMIT 1`,
            [phone, purpose, otp]
        );

        if (result.rows.length === 0) {
            // Increment failed attempts
            await pool.query(
                `UPDATE otp_codes 
                 SET attempts = attempts + 1 
                 WHERE phone_number = $1 AND purpose = $2`,
                [phone, purpose]
            );

            return {
                success: false,
                message: 'Invalid OTP'
            };
        }

        const otpRecord = result.rows[0];

        // Check if expired
        if (new Date() > new Date(otpRecord.expires_at)) {
            return {
                success: false,
                message: 'OTP has expired'
            };
        }

        // Check attempts
        if (otpRecord.attempts >= 5) {
            return {
                success: false,
                message: 'Too many failed attempts. Please request a new OTP.'
            };
        }

        // OTP is valid - delete it
        await pool.query(
            `DELETE FROM otp_codes WHERE phone_number = $1 AND purpose = $2`,
            [phone, purpose]
        );

        console.log(`✅ WhatsApp OTP verified for ${phone}`);

        return {
            success: true,
            message: 'OTP verified successfully'
        };

    } catch (error) {
        console.error('❌ Error verifying WhatsApp OTP:', error);
        return {
            success: false,
            message: 'Failed to verify OTP',
            error: error.message
        };
    }
}

module.exports = {
    sendWhatsAppOTP,
    verifyWhatsAppOTP,
    generateOTP
};
