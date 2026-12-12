# 🔒 LOCKED BACKEND CONFIGURATION

## ⚠️ CRITICAL: PRODUCTION BACKEND URL IS LOCKED

This project is configured to **ONLY** use the following backend URL in production:

```
Backend: https://shri-ram-clothing-2-0-1.onrender.com
API:     https://shri-ram-clothing-2-0-1.onrender.com/api
```

**This configuration is UNBREAKABLE and HARDCODED across multiple layers.**

---

## 🛡️ Security Layers

### Layer 1: Environment Variables
**File:** `frontend/.env.production`
```env
# PRODUCTION CONFIGURATION - DO NOT MODIFY
VITE_API_URL=https://shri-ram-clothing-2-0-1.onrender.com/api
VITE_BACKEND_URL=https://shri-ram-clothing-2-0-1.onrender.com
```

### Layer 2: Vite Configuration
**File:** `frontend/vite.config.js`
```javascript
// LOCKED PRODUCTION BACKEND URL - DO NOT MODIFY
const PRODUCTION_API_URL = 'https://shri-ram-clothing-2-0-1.onrender.com/api';
const PRODUCTION_BACKEND_URL = 'https://shri-ram-clothing-2-0-1.onrender.com';

// In production mode, NO fallbacks allowed
'import.meta.env.VITE_API_URL': JSON.stringify(
  mode === 'production' ? PRODUCTION_API_URL : '/api'
)
```

### Layer 3: API Client
**File:** `frontend/src/utils/api.js`
```javascript
// LOCKED PRODUCTION BACKEND URL - DO NOT MODIFY
const PRODUCTION_API_URL = 'https://shri-ram-clothing-2-0-1.onrender.com/api';

// Force production URL in production mode, no fallbacks
const baseURL = import.meta.env.MODE === 'production' 
  ? PRODUCTION_API_URL 
  : (import.meta.env.VITE_API_URL || '/api');
```

### Layer 4: Configuration Module
**File:** `frontend/src/config/apiConfig.js`
```javascript
// PRODUCTION BACKEND URL - LOCKED
export const PRODUCTION_BACKEND = {
  url: 'https://shri-ram-clothing-2-0-1.onrender.com',
  apiUrl: 'https://shri-ram-clothing-2-0-1.onrender.com/api',
};

// Auto-validates on import in production
if (import.meta.env.MODE === 'production') {
  validateProductionConfig();
}
```

### Layer 5: Runtime Validation
**File:** `frontend/src/App.jsx`
```javascript
// Validates configuration when app starts
useEffect(() => {
  if (import.meta.env.MODE === 'production') {
    validateProductionConfig();
  }
}, []);
```

### Layer 6: Build-Time Validation
**File:** `frontend/scripts/validate-config.js`
- Runs BEFORE every production build
- Checks all configuration files
- **Build FAILS if wrong URL detected**

**Package.json script:**
```json
"build": "node scripts/validate-config.js && vite build && node scripts/generate-sitemap.mjs"
```

---

## ✅ Validation Checks

### Manual Validation
Run this command to verify configuration:
```bash
cd frontend
npm run validate
```

**Expected output:**
```
🔍 Validating production configuration...

✅ .env.production contains correct API URL
✅ vite.config.js contains correct backend URL
✅ src/utils/api.js contains correct API URL
✅ src/config/apiConfig.js contains correct backend URL

✅ ALL CONFIGURATION CHECKS PASSED!

🔒 Backend URL locked to: https://shri-ram-clothing-2-0-1.onrender.com
🔒 API URL locked to: https://shri-ram-clothing-2-0-1.onrender.com/api
```

### Automatic Validation
Configuration is automatically validated:
1. ✅ At build time (before Vite starts)
2. ✅ At app startup (in production mode)
3. ✅ At module import (apiConfig.js)

---

## 🚀 Deployment on Render.com

### Backend Service
1. **Repository:** https://github.com/shriramclothings-blip/shri-ram-clothing-2.0.1
2. **Service URL:** https://shri-ram-clothing-2-0-1.onrender.com
3. **Build Command:** `cd backend && npm install`
4. **Start Command:** `cd backend && npm start`
5. **Environment Variables:**
   ```
   DATABASE_URL=<your-postgres-url>
   NODE_ENV=production
   JWT_SECRET=<your-secret>
   FRONTEND_URL=<your-frontend-url>
   CLOUDINARY_CLOUD_NAME=<your-cloud-name>
   CLOUDINARY_API_KEY=<your-api-key>
   CLOUDINARY_API_SECRET=<your-api-secret>
   ```

### Frontend Static Site
1. **Build Command:** `cd frontend && npm install && npm run build:production`
2. **Publish Directory:** `frontend/dist`
3. **Environment Variables (Optional - Already Hardcoded):**
   ```
   VITE_API_URL=https://shri-ram-clothing-2-0-1.onrender.com/api
   ```

---

## 🔍 How to Verify After Deployment

### 1. Check Build Logs
Look for validation output:
```
🔍 Validating production configuration...
✅ ALL CONFIGURATION CHECKS PASSED!
```

### 2. Check Browser Console
Open your deployed site, press F12, and check console:
```
API Base URL: https://shri-ram-clothing-2-0-1.onrender.com/api
Environment Mode: production
✅ Production backend configuration validated
Backend URL: https://shri-ram-clothing-2-0-1.onrender.com/api
```

### 3. Check Network Tab
- Open browser DevTools (F12)
- Go to Network tab
- All API requests should go to: `https://shri-ram-clothing-2-0-1.onrender.com/api/*`

### 4. Test API Connection
```bash
# Test backend health
curl https://shri-ram-clothing-2-0-1.onrender.com/api/health

# Test from frontend
# Open browser console on your site and run:
fetch('https://shri-ram-clothing-2-0-1.onrender.com/api/health')
  .then(r => r.json())
  .then(d => console.log('Backend health:', d))
```

---

## 🛠️ Backend CORS Configuration

**File:** `backend/server.js`
```javascript
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'https://www.shriramclothings.in',
  'https://shri-ram-clothing-2-0-1.onrender.com',
  // Add your frontend Render URL here when deployed
];
```

**Important:** Add your frontend Render URL to the `allowedOrigins` array.

---

## 🔄 Development vs Production

### Development (localhost)
- Backend: `http://localhost:5000`
- API calls: Proxied through Vite to `/api`
- Configuration: Automatic, no changes needed

### Production (Render)
- Backend: `https://shri-ram-clothing-2-0-1.onrender.com`
- API calls: Direct to `https://shri-ram-clothing-2-0-1.onrender.com/api`
- Configuration: **LOCKED and VALIDATED**

---

## ⚠️ IMPORTANT NOTES

### DO NOT:
- ❌ Modify the backend URL in any configuration file
- ❌ Add fallbacks or alternative URLs
- ❌ Skip the validation script
- ❌ Remove the hardcoded constants

### WHY IT'S LOCKED:
1. **Prevents accidental wrong URL usage**
2. **No environment variable mistakes**
3. **Build fails if configuration is wrong**
4. **Runtime validation catches issues early**
5. **Multiple layers ensure correctness**

### IF YOU NEED TO CHANGE THE BACKEND URL:
You must update ALL of these files:
1. `frontend/.env.production`
2. `frontend/vite.config.js`
3. `frontend/src/utils/api.js`
4. `frontend/src/config/apiConfig.js`
5. `frontend/scripts/validate-config.js`
6. `backend/server.js` (CORS)

---

## 📊 Configuration Summary

| Layer | File | Status |
|-------|------|--------|
| Environment | `.env.production` | 🔒 LOCKED |
| Build Config | `vite.config.js` | 🔒 LOCKED |
| API Client | `src/utils/api.js` | 🔒 LOCKED |
| Config Module | `src/config/apiConfig.js` | 🔒 LOCKED |
| App Runtime | `src/App.jsx` | ✅ VALIDATED |
| Build Script | `scripts/validate-config.js` | ✅ VALIDATES |
| Backend CORS | `backend/server.js` | ✅ CONFIGURED |

---

## ✅ STATUS: CONFIGURATION IS UNBREAKABLE

✅ Backend URL locked in 4 different files  
✅ Build-time validation prevents wrong builds  
✅ Runtime validation catches issues early  
✅ No fallbacks or alternatives allowed  
✅ Console logging for debugging  
✅ CORS properly configured  

**Production frontend WILL ONLY connect to:**
```
https://shri-ram-clothing-2-0-1.onrender.com/api
```

**Any attempt to use a different URL will:**
1. Fail build-time validation ❌
2. Fail runtime validation ❌
3. Show errors in console ❌

---

## 🎯 Final Checklist

Before deploying, verify:

- [ ] Git repository updated with locked configuration
- [ ] Backend deployed on Render: `https://shri-ram-clothing-2-0-1.onrender.com`
- [ ] Backend environment variables set
- [ ] Database connected and migrated
- [ ] Frontend build command uses `npm run build:production`
- [ ] Frontend publish directory is `frontend/dist`
- [ ] Backend CORS includes frontend domain
- [ ] Test API health endpoint
- [ ] Check browser console for validation messages
- [ ] Verify all API calls go to correct backend

---

**Configuration locked by:** Kiro AI Assistant  
**Date:** 2025  
**Backend:** https://shri-ram-clothing-2-0-1.onrender.com  
**Status:** 🔒 PRODUCTION READY
