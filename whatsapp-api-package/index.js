/**
 * Shri Ram Clothings WhatsApp API Client
 * 
 * 🚀 Plug-and-play WhatsApp messaging for any project
 * Simply copy this folder and configure config.js
 * 
 * @module @shriramclothings/whatsapp-api
 */

const axios = require('axios');
const config = require('./config');

class WhatsAppAPI {
  constructor(customConfig = {}) {
    // Merge custom config with defaults
    this.config = { ...config, ...customConfig };
    
    // Build base URL
    this.baseURL = `${this.config.BACKEND_URL}${this.config.API_PREFIX}${this.config.WHATSAPP_ROUTE}`;
    
    // Auth token
    this.authToken = this.config.AUTH_TOKEN;
    
    // Rate limiting
    this.requestCount = 0;
    this.resetRateLimitTimer();
    
    // Debug logger
    this.log = this.config.DEBUG ? console.log : () => {};
    
    this.log('✅ WhatsApp API Client initialized');
    this.log('📡 Backend:', this.config.BACKEND_URL);
    this.log('📞 Instance:', this.config.DEFAULT_INSTANCE);
  }
  
  /**
   * Initialize the API (authenticate if needed)
   */
  async init() {
    try {
      // If no auth token, try to login
      if (!this.authToken && this.config.AUTH_EMAIL && this.config.AUTH_PASSWORD) {
        this.log('🔐 Logging in...');
        await this.login();
      }
      
      // Check if instance exists, create if needed
      if (this.config.AUTO_CREATE_INSTANCE) {
        await this.ensureInstanceExists();
      }
      
      this.log('✅ WhatsApp API ready');
      return { success: true };
    } catch (error) {
      console.error('❌ Failed to initialize WhatsApp API:', error.message);
      throw error;
    }
  }
  
  /**
   * Login to get auth token
   */
  async login() {
    try {
      const response = await axios.post(
        `${this.config.BACKEND_URL}${this.config.API_PREFIX}/auth/login`,
        {
          email: this.config.AUTH_EMAIL,
          password: this.config.AUTH_PASSWORD
        },
        { timeout: this.config.REQUEST_TIMEOUT }
      );
      
      if (response.data.token) {
        this.authToken = response.data.token;
        this.log('✅ Login successful');
        return { success: true, token: this.authToken };
      }
      
      throw new Error('No token received');
    } catch (error) {
      console.error('❌ Login failed:', error.message);
      throw error;
    }
  }
  
  /**
   * Make authenticated API request
   */
  async request(method, endpoint, data = null, retries = 0) {
    try {
      // Rate limiting check
      if (this.config.RATE_LIMIT.enabled) {
        if (this.requestCount >= this.config.RATE_LIMIT.maxRequestsPerMinute) {
          throw new Error('Rate limit exceeded. Please wait before making more requests.');
        }
        this.requestCount++;
      }
      
      const url = `${this.baseURL}${endpoint}`;
      this.log(`📤 ${method.toUpperCase()} ${url}`);
      
      const options = {
        method,
        url,
        headers: {
          'Content-Type': 'application/json',
          ...(this.authToken ? { 'Authorization': `Bearer ${this.authToken}` } : {})
        },
        timeout: this.config.REQUEST_TIMEOUT
      };
      
      if (data) {
        if (method.toLowerCase() === 'get') {
          options.params = data;
        } else {
          options.data = data;
        }
      }
      
      const response = await axios(options);
      this.log('📥 Response:', response.data);
      
      return response.data;
    } catch (error) {
      console.error(`❌ Request failed:`, error.message);
      
      // Retry logic
      if (this.config.RETRY_FAILED_REQUESTS && retries < this.config.MAX_RETRIES) {
        this.log(`🔄 Retrying... (${retries + 1}/${this.config.MAX_RETRIES})`);
        await this.delay(1000 * (retries + 1));
        return this.request(method, endpoint, data, retries + 1);
      }
      
      throw error;
    }
  }
  
  /**
   * Ensure WhatsApp instance exists
   */
  async ensureInstanceExists() {
    try {
      const instances = await this.listInstances();
      const exists = instances.instances?.some(
        inst => inst.instance_name === this.config.DEFAULT_INSTANCE
      );
      
      if (!exists) {
        this.log('📱 Creating WhatsApp instance...');
        await this.createInstance(this.config.DEFAULT_INSTANCE);
      }
    } catch (error) {
      this.log('⚠️ Could not verify instance:', error.message);
    }
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Instance Management
  // ═══════════════════════════════════════════════════════════════
  
  /**
   * Create new WhatsApp instance
   */
  async createInstance(instanceName = null) {
    return this.request('POST', '/instances/create', {
      instanceName: instanceName || this.config.DEFAULT_INSTANCE
    });
  }
  
  /**
   * Get instance status and QR code
   */
  async getInstanceStatus(instanceName = null) {
    const name = instanceName || this.config.DEFAULT_INSTANCE;
    return this.request('GET', `/instances/${name}/status`);
  }
  
  /**
   * List all instances
   */
  async listInstances() {
    return this.request('GET', '/instances');
  }
  
  /**
   * Disconnect instance
   */
  async disconnectInstance(instanceName = null) {
    const name = instanceName || this.config.DEFAULT_INSTANCE;
    return this.request('POST', `/instances/${name}/disconnect`);
  }
  
  /**
   * Reset instance (clear session)
   */
  async resetInstance(instanceName = null) {
    const name = instanceName || this.config.DEFAULT_INSTANCE;
    return this.request('POST', `/instances/${name}/reset`);
  }
  
  /**
   * Get QR code for scanning (returns data URL)
   */
  async getQRCode(instanceName = null) {
    const status = await this.getInstanceStatus(instanceName);
    return status.instance?.qrCode || null;
  }
  
  /**
   * Wait for WhatsApp connection
   */
  async waitForConnection(instanceName = null, maxWaitTime = 120000) {
    const name = instanceName || this.config.DEFAULT_INSTANCE;
    const startTime = Date.now();
    
    while (Date.now() - startTime < maxWaitTime) {
      const status = await this.getInstanceStatus(name);
      
      if (status.instance?.status === 'connected') {
        this.log('✅ WhatsApp connected!');
        return { success: true, instance: status.instance };
      }
      
      this.log(`⏳ Waiting for connection... (${status.instance?.status})`);
      await this.delay(3000);
    }
    
    throw new Error('Connection timeout');
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Messaging
  // ═══════════════════════════════════════════════════════════════
  
  /**
   * Send WhatsApp message
   */
  async sendMessage(phone, message, instanceName = null) {
    return this.request('POST', '/send', {
      phone: this.formatPhone(phone),
      message,
      instanceName: instanceName || this.config.DEFAULT_INSTANCE
    });
  }
  
  /**
   * Send message using template
   */
  async sendTemplate(templateName, phone, variables = {}, instanceName = null) {
    return this.request('POST', '/send-template', {
      templateName,
      phone: this.formatPhone(phone),
      variables,
      instanceName: instanceName || this.config.DEFAULT_INSTANCE
    });
  }
  
  /**
   * Send bulk messages (with rate limiting)
   */
  async sendBulk(phoneNumbers, message, instanceName = null) {
    const results = [];
    
    for (const phone of phoneNumbers) {
      try {
        const result = await this.sendMessage(phone, message, instanceName);
        results.push({ phone, success: true, result });
        
        // Delay between messages (rate limiting)
        await this.delay(3000);
      } catch (error) {
        results.push({ phone, success: false, error: error.message });
      }
    }
    
    return {
      success: true,
      total: phoneNumbers.length,
      sent: results.filter(r => r.success).length,
      failed: results.filter(r => !r.success).length,
      results
    };
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Templates
  // ═══════════════════════════════════════════════════════════════
  
  /**
   * Get all message templates
   */
  async getTemplates(filters = {}) {
    return this.request('GET', '/templates', filters);
  }
  
  /**
   * Create or update template
   */
  async saveTemplate(templateData) {
    return this.request('POST', '/templates', templateData);
  }
  
  /**
   * Delete template
   */
  async deleteTemplate(templateId) {
    return this.request('DELETE', `/templates/${templateId}`);
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Incoming Messages
  // ═══════════════════════════════════════════════════════════════
  
  /**
   * Get incoming messages
   */
  async getIncomingMessages(filters = {}) {
    return this.request('GET', '/incoming', filters);
  }
  
  /**
   * Mark message as read
   */
  async markMessageRead(messageId) {
    return this.request('PUT', `/incoming/${messageId}/read`);
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Campaigns
  // ═══════════════════════════════════════════════════════════════
  
  /**
   * Create campaign
   */
  async createCampaign(campaignData) {
    return this.request('POST', '/campaigns', campaignData);
  }
  
  /**
   * Get all campaigns
   */
  async getCampaigns() {
    return this.request('GET', '/campaigns');
  }
  
  /**
   * Get campaign by ID
   */
  async getCampaign(campaignId) {
    return this.request('GET', `/campaigns/${campaignId}`);
  }
  
  /**
   * Launch campaign
   */
  async launchCampaign(campaignId) {
    return this.request('POST', `/campaigns/${campaignId}/launch`);
  }
  
  /**
   * Pause campaign
   */
  async pauseCampaign(campaignId) {
    return this.request('POST', `/campaigns/${campaignId}/pause`);
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Analytics & Logs
  // ═══════════════════════════════════════════════════════════════
  
  /**
   * Get message logs
   */
  async getMessageLogs(filters = {}) {
    return this.request('GET', '/logs', filters);
  }
  
  /**
   * Get analytics
   */
  async getAnalytics(filters = {}) {
    return this.request('GET', '/analytics', filters);
  }
  
  /**
   * Get settings
   */
  async getSettings() {
    return this.request('GET', '/settings');
  }
  
  /**
   * Update setting
   */
  async updateSetting(key, value) {
    return this.request('PUT', `/settings/${key}`, { value });
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Utility Methods
  // ═══════════════════════════════════════════════════════════════
  
  /**
   * Format phone number (add country code if needed)
   */
  formatPhone(phone) {
    // Remove all non-digit characters
    let cleaned = phone.replace(/\D/g, '');
    
    // Add country code if not present (assuming India +91)
    if (cleaned.length === 10) {
      cleaned = '91' + cleaned;
    }
    
    return cleaned;
  }
  
  /**
   * Delay helper
   */
  delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
  
  /**
   * Reset rate limit counter
   */
  resetRateLimitTimer() {
    setInterval(() => {
      this.requestCount = 0;
    }, 60000);
  }
  
  // ═══════════════════════════════════════════════════════════════
  // Quick Helper Methods (Most Common Use Cases)
  // ═══════════════════════════════════════════════════════════════
  
  /**
   * Quick send - Initialize and send message in one call
   */
  async quickSend(phone, message) {
    if (!this.authToken) {
      await this.init();
    }
    return this.sendMessage(phone, message);
  }
  
  /**
   * Send OTP message
   */
  async sendOTP(phone, otp) {
    const message = `Your OTP for ${this.config.BRANDING.businessName} is: ${otp}\n\nValid for 10 minutes. Do not share with anyone.`;
    return this.quickSend(phone, message);
  }
  
  /**
   * Send order confirmation
   */
  async sendOrderConfirmation(phone, orderDetails) {
    const message = `✅ Order Confirmed!\n\nOrder ID: ${orderDetails.orderId}\nAmount: ₹${orderDetails.amount}\n\nThank you for shopping with ${this.config.BRANDING.businessName}!\n\nTrack: ${this.config.BRANDING.websiteUrl}/orders/${orderDetails.orderId}`;
    return this.quickSend(phone, message);
  }
  
  /**
   * Send shipping update
   */
  async sendShippingUpdate(phone, trackingDetails) {
    const message = `📦 Your order is on the way!\n\nOrder ID: ${trackingDetails.orderId}\nTracking: ${trackingDetails.trackingNumber}\nExpected Delivery: ${trackingDetails.expectedDate}\n\n${this.config.BRANDING.businessName}`;
    return this.quickSend(phone, message);
  }
  
  /**
   * Send custom branded message
   */
  async sendBrandedMessage(phone, messageBody) {
    const message = `${messageBody}\n\n---\n${this.config.BRANDING.businessName}\n${this.config.BRANDING.supportPhone}`;
    return this.quickSend(phone, message);
  }
}

// Export singleton instance for easy use
const whatsappAPI = new WhatsAppAPI();

// Export both class and instance
module.exports = WhatsAppAPI;
module.exports.default = whatsappAPI;
module.exports.WhatsAppAPI = WhatsAppAPI;
