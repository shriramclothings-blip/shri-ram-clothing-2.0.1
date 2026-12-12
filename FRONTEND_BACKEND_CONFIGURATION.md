# Frontend-Backend Configuration Summary

## Backend URL
**Production Backend:** `https://shri-ram-clothing-2-0-1.onrender.com`

## Frontend Configuration

### 1. Environment Variables (`.env.production`)
```env
VITE_API_URL=https://shri-ram-clothing-2-0-1.onrender.com/api
VITE_SITE_URL=https://www.shriramclothings.in
VITE_VAPID_PUBLIC_KEY=BBx36zewrRFGX2UbSDNgB7hvAY49dLhFxdJGJRxGMriCk69fjlekNLEnAYH5hkDoBSIjNI9nk5wPVHwp_wd090M
VITE_GOOGLE_CLIENT_ID=637562510102-bg275jftoknqm5b5omsnde69su88r6h3.apps.googleusercontent.com
```

### 2. Vite Config Fallback (`vite.config.js`)
```javascript
'import.meta.env.VITE_API_URL': JSON.stringify(
  env.VITE_API_URL ||
    process.env.VITE_API_URL ||
    (mode === 'production'
      ? 'https://shri-ram-clothing-2-0-1.onrender.com/api'
      : '/api')
)
```

### 3. API Client (`frontend/src/utils/api.js`)
```javascript
const baseURL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL,
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
});
```

## Backend Configuration

### CORS Settings (`backend/server.js`)
```javascript
const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:3000',
  'https://www.shriramclothings.in',
  'https://shri-ram-clothing-2-0-1.onrender.com'
];
```

## How It Works

### Development Mode
- Frontend runs on `http://localhost:5173`
- API calls use Vite proxy: `/api` → `http://localhost:5000`
- Backend runs locally on `http://localhost:5000`

### Production Mode
- Frontend uses: `https://shri-ram-clothing-2-0-1.onrender.com/api`
- All API calls go directly to Render backend
- CORS allows requests from production frontend domain

## Deployment Checklist

### ✅ Already Configured
- [x] Frontend `.env.production` has correct backend URL
- [x] Vite config has fallback production URL
- [x] Backend CORS allows frontend domain
- [x] API client uses `VITE_API_URL` environment variable
- [x] Changes committed and pushed to GitHub

### Next Steps on Render.com

#### Backend Service
1. **Service Name:** `shri-ram-clothing-2-0-1`
2. **Environment Variables to Set:**
   ```
   DATABASE_URL=postgresql://user:password@host:5432/database
   FRONTEND_URL=https://your-frontend-domain.onrender.com
   NODE_ENV=production
   JWT_SECRET=your-secret-key
   CLOUDINARY_CLOUD_NAME=your-cloud-name
   CLOUDINARY_API_KEY=your-api-key
   CLOUDINARY_API_SECRET=your-api-secret
   ```
3. **Build Command:** `cd backend && npm install`
4. **Start Command:** `cd backend && npm start`

#### Frontend Static Site
1. **Build Command:** `cd frontend && npm install && npm run build`
2. **Publish Directory:** `frontend/dist`
3. **Environment Variables to Set:**
   ```
   VITE_API_URL=https://shri-ram-clothing-2-0-1.onrender.com/api
   VITE_SITE_URL=https://your-frontend-domain.onrender.com
   VITE_VAPID_PUBLIC_KEY=BBx36zewrRFGX2UbSDNgB7hvAY49dLhFxdJGJRxGMriCk69fjlekNLEnAYH5hkDoBSIjNI9nk5wPVHwp_wd090M
   VITE_GOOGLE_CLIENT_ID=637562510102-bg275jftoknqm5b5omsnde69su88r6h3.apps.googleusercontent.com
   ```

## Testing

### 1. Test Backend Health
```bash
curl https://shri-ram-clothing-2-0-1.onrender.com/api/health
```

### 2. Test Frontend API Connection
1. Open browser console (F12)
2. Navigate to your frontend URL
3. Check for CORS errors
4. Try logging in or loading homepage settings

### 3. Test Category Settings
1. Login to admin panel
2. Go to Homepage → Categories tab
3. Toggle Men's/Women's categories
4. Verify changes reflect on frontend

## Troubleshooting

### CORS Errors
- Verify `FRONTEND_URL` environment variable in backend
- Check backend logs for CORS origin rejections
- Ensure frontend domain is in `allowedOrigins` array

### API Connection Fails
- Check backend service is running (green status on Render)
- Verify `VITE_API_URL` includes `/api` suffix
- Check browser network tab for 404 or 500 errors

### Database Connection Issues
- Verify `DATABASE_URL` is correct PostgreSQL connection string
- Check database migrations ran successfully
- Review backend logs for database errors

## Configuration Status: ✅ COMPLETE
All frontend files are correctly configured to use:
`https://shri-ram-clothing-2-0-1.onrender.com/api`

The configuration is production-ready. Deploy on Render and test!
