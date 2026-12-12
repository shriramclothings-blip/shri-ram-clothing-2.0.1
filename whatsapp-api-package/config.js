/**
 * WhatsApp API Configuration
 * 
 * ⚙️ CUSTOMIZE THIS FILE FOR YOUR PROJECT
 * Copy this entire folder to your project and update these values
 */

module.exports = {
  // ═══════════════════════════════════════════════════════════════
  // 🔗 Backend Configuration (REQUIRED)
  // ═══════════════════════════════════════════════════════════════
  
  // Your local backend URL
  BACKEND_URL: 'http://localhost:5000',
  
  // API endpoint prefix (usually /api)
  API_PREFIX: '/api',
  
  // WhatsApp API route prefix
  WHATSAPP_ROUTE: '/whatsapp',
  
  // ═══════════════════════════════════════════════════════════════
  // 🔐 Authentication (REQUIRED)
  // ═══════════════════════════════════════════════════════════════
  
  // Your admin/API credentials
  // Option 1: Provide auth token directly
  AUTH_TOKEN: null, // Set this to your JWT token if you have one
  
  // Option 2: Provide credentials to auto-login
  AUTH_EMAIL: 'admin@norenfashion.in',
  AUTH_PASSWORD: 'Noren@Admin2024',
  
  // ═══════════════════════════════════════════════════════════════
  // 🎨 Custom Branding (OPTIONAL)
  // ═══════════════════════════════════════════════════════════════
  
  BRANDING: {
    // Your business name (used in WhatsApp)
    businessName: 'Shri Ram Clothings',
    
    // Support phone number (displayed to users)
    supportPhone: '+917984626447',
    
    // Your website URL
    websiteUrl: 'https://www.shriramclothings.in',
    
    // Company info for message footers
    companyInfo: {
      name: 'Shri Ram Clothings',
      address: 'Silver Square Link, Near Sravan Choukdi, Bharuch, Gujarat - 392001',
      email: 'support@shriramclothings.in'
    }
  },
  
  // ═══════════════════════════════════════════════════════════════
  // ⚡ WhatsApp Instance Settings (OPTIONAL)
  // ═══════════════════════════════════════════════════════════════
  
  // Default WhatsApp instance name (use 'default' or create custom)
  DEFAULT_INSTANCE: 'default',
  
  // Automatically create instance if it doesn't exist
  AUTO_CREATE_INSTANCE: true,
  
  // ═══════════════════════════════════════════════════════════════
  // 🔧 Advanced Settings (OPTIONAL)
  // ═══════════════════════════════════════════════════════════════
  
  // Request timeout in milliseconds
  REQUEST_TIMEOUT: 30000,
  
  // Retry failed requests
  RETRY_FAILED_REQUESTS: true,
  MAX_RETRIES: 3,
  
  // Enable debug logging
  DEBUG: false,
  
  // Rate limiting
  RATE_LIMIT: {
    enabled: true,
    maxRequestsPerMinute: 20
  }
};
