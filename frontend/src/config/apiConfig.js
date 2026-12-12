/**
 * API Configuration - LOCKED TO PRODUCTION BACKEND
 * 
 * This configuration is hardcoded to prevent any accidental changes
 * DO NOT MODIFY THESE VALUES
 */

// PRODUCTION BACKEND URL - LOCKED
export const PRODUCTION_BACKEND = {
  url: 'https://shri-ram-clothing-2-0-1.onrender.com',
  apiUrl: 'https://shri-ram-clothing-2-0-1.onrender.com/api',
  websiteUrl: 'https://www.shriramclothings.in'
};

// Development local backend
export const DEVELOPMENT_BACKEND = {
  url: 'http://localhost:5000',
  apiUrl: '/api', // Proxied through Vite
  websiteUrl: 'http://localhost:5173'
};

/**
 * Get the correct backend configuration based on environment
 * Production ALWAYS uses the locked Render URL
 */
export const getBackendConfig = () => {
  const isProduction = import.meta.env.MODE === 'production' || 
                       import.meta.env.PROD === true ||
                       window.location.hostname !== 'localhost';
  
  return isProduction ? PRODUCTION_BACKEND : DEVELOPMENT_BACKEND;
};

/**
 * Get API base URL - LOCKED for production
 */
export const getApiUrl = () => {
  const config = getBackendConfig();
  return config.apiUrl;
};

/**
 * Validate that production is using correct backend
 */
export const validateProductionConfig = () => {
  if (import.meta.env.MODE === 'production') {
    const apiUrl = getApiUrl();
    
    if (!apiUrl.includes('shri-ram-clothing-2-0-1.onrender.com')) {
      console.error('❌ CRITICAL: Production is not using the correct backend URL!');
      console.error('Expected: https://shri-ram-clothing-2-0-1.onrender.com/api');
      console.error('Got:', apiUrl);
      throw new Error('Invalid production backend configuration');
    }
    
    console.log('✅ Production backend configuration validated');
    console.log('Backend URL:', apiUrl);
  }
};

// Auto-validate on import in production
if (import.meta.env.MODE === 'production') {
  validateProductionConfig();
}

export default {
  PRODUCTION_BACKEND,
  DEVELOPMENT_BACKEND,
  getBackendConfig,
  getApiUrl,
  validateProductionConfig
};
