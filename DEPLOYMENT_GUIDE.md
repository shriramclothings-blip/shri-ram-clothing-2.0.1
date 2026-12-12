# Deployment Guide - Category Controls Feature

## Pre-Deployment Checklist

- [ ] Backend and frontend code changes committed
- [ ] Database backup created
- [ ] Admin user credentials ready for testing

## Deployment Steps

### 1. Database (No Migration Required!)

The feature uses the existing `src_homepage_settings` table. No schema changes needed.

**Optional:** Pre-populate default settings (automatically created on first access):
```sql
-- Only if you want to pre-configure (optional)
INSERT INTO src_homepage_settings (business_id, key, value, updated_at)
VALUES (
  NULL, 
  'category_settings',
  '{"men_enabled":true,"women_enabled":true,"custom_categories":[]}',
  NOW()
)
ON CONFLICT (business_id, key) DO NOTHING;
```

### 2. Backend Deployment

```bash
cd backend

# Pull latest code
git pull origin main

# Install dependencies (if any new ones - none in this case)
npm install

# Restart the server
pm2 restart shriram-backend
# OR
npm run start
```

**Verify backend:**
```bash
# Test the new endpoint
curl http://localhost:5000/api/homepage/category-settings
# Should return: {"men_enabled":true,"women_enabled":true,"custom_categories":[]}
```

### 3. Frontend Deployment

```bash
cd frontend

# Pull latest code
git pull origin main

# Install dependencies (none new)
npm install

# Build for production
npm run build

# Deploy build folder to your hosting
# (Netlify / Vercel / S3 / Your server)
```

**For manual server deployment:**
```bash
# Copy build to nginx/apache webroot
sudo cp -r dist/* /var/www/shriramclothings/
sudo systemctl restart nginx
```

### 4. Post-Deployment Verification

#### Backend Health Check
1. Access: `https://your-api.com/api/homepage/category-settings`
2. Should return valid JSON with `men_enabled`, `women_enabled`, `custom_categories`

#### Admin Panel Check
1. Login as admin: `https://your-site.com/admin`
2. Navigate to: **Homepage → Categories tab**
3. Verify:
   - Toggle switches for Men's and Women's categories
   - "Add Category" button functional
   - Settings save without errors

#### Frontend Check
1. Visit homepage: `https://your-site.com/`
2. Check navbar has Men's and Women's links
3. Click Men's → verify dropdown shows 21 categories
4. Click Women's → verify mega-dropdown shows 20+ options
5. Visit shop page: `/shop`
6. Verify gender tabs show Men and Women

#### Test Category Disabling
1. In admin, toggle **Women's category OFF**
2. Refresh homepage
3. Verify:
   - Women's link removed from navbar
   - "Kurti & Kurta" link removed
   - Women's sections removed from homepage
   - Shop page has no "Women" tab
4. Toggle Women's **back ON**
5. Verify everything restored

#### Test Custom Categories
1. In admin Categories tab, click "Add Category"
2. Create category:
   - Display Name: `Kids`
   - Slug: `kids` (auto-generated)
   - Gender: `Unisex`
   - Enabled: ✅
3. Click "Add Category"
4. Refresh homepage
5. Verify:
   - "Kids" link appears in navbar
   - Shop page has "Kids" tab
   - Clicking navigates to `/shop?category=kids`

### 5. Rollback Plan (If Needed)

If something goes wrong, rollback is simple:

**Backend Rollback:**
```bash
cd backend
git checkout <previous-commit-hash>
pm2 restart shriram-backend
```

**Frontend Rollback:**
```bash
cd frontend
git checkout <previous-commit-hash>
npm run build
# Re-deploy build folder
```

**Data Rollback:**
No database changes were made, so no data rollback needed. If you want to reset category settings:
```sql
DELETE FROM src_homepage_settings WHERE key = 'category_settings';
```

## Common Issues & Fixes

### Issue 1: "Category settings not loading"
**Symptom:** Admin panel shows loading spinner forever  
**Fix:**
```bash
# Check backend logs
pm2 logs shriram-backend

# Verify endpoint accessible
curl http://localhost:5000/api/homepage/admin/category-settings \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"

# Check database connection
psql -U your_user -d shriram_db -c "SELECT * FROM src_homepage_settings WHERE key='category_settings';"
```

### Issue 2: "Changes not reflecting on frontend"
**Symptom:** Toggle category off but still shows on site  
**Fix:**
1. Clear browser cache (Ctrl+Shift+R)
2. Check if frontend is using cached context:
   ```js
   // In browser console
   localStorage.clear();
   sessionStorage.clear();
   location.reload();
   ```
3. Verify API returns updated settings:
   ```bash
   curl https://your-api.com/api/homepage/category-settings
   ```

### Issue 3: "Custom category slug conflicts"
**Symptom:** Error when adding category with existing slug  
**Fix:**
- Use a different slug (e.g., `kids-wear` instead of `kids`)
- Or delete the existing category first
- System prevents duplicate slugs automatically

### Issue 4: "Navbar broken on mobile"
**Symptom:** Mobile menu doesn't show category filters  
**Fix:**
1. Check browser console for errors
2. Verify `useSiteSettings()` hook loads correctly
3. Clear service worker cache:
   ```js
   navigator.serviceWorker.getRegistrations().then(r => r.forEach(reg => reg.unregister()));
   ```

## Performance Notes

- **Initial Load:** Category settings fetched once on app load (~50ms)
- **Cached:** Settings cached in React context (no re-fetch on page navigation)
- **Updates:** When admin saves, context refetches globally (~200ms)
- **Database Impact:** Single row read per request (negligible)

## Security Considerations

- ✅ Category settings require admin authentication
- ✅ Public endpoint `/category-settings` is read-only
- ✅ Input validation on custom category slugs (no SQL injection risk)
- ✅ No XSS risk (all user inputs sanitized)

## Monitoring

Add these to your monitoring dashboard:

**Key Metrics:**
- API endpoint latency: `/api/homepage/category-settings`
- Admin saves: `PUT /api/homepage/admin/category-settings`
- Error rate on category settings endpoints
- User navigation patterns after category changes

**Alerts:**
- Alert if category settings endpoint > 500ms response time
- Alert if category settings save fails > 3 times in 10 minutes

## Success Criteria

✅ **Functional Requirements:**
- Admin can enable/disable Men's category site-wide
- Admin can enable/disable Women's category site-wide
- Admin can add unlimited custom categories
- Changes reflect instantly across all pages
- Mobile and desktop navigation both update

✅ **Performance Requirements:**
- Settings load < 200ms
- No increase in page load time
- No memory leaks from context updates

✅ **User Experience:**
- Clear visual feedback on toggle state
- No broken links when categories disabled
- Smooth transitions (no layout shift)

## Support Contacts

- **Backend Issues:** Check `backend/controllers/homepageController.js`
- **Frontend Issues:** Check `frontend/src/context/SiteSettingsContext.jsx`
- **Admin Panel Issues:** Check `frontend/src/pages/admin/AdminCategorySettings.jsx`

## Documentation Links

- Main Implementation Summary: `IMPLEMENTATION_SUMMARY.md`
- Backend Controller: `backend/controllers/homepageController.js` (lines 165-220)
- Frontend Context: `frontend/src/context/SiteSettingsContext.jsx`
- Admin Component: `frontend/src/pages/admin/AdminCategorySettings.jsx`

---

**Deployment Date:** _______________  
**Deployed By:** _______________  
**Verified By:** _______________  
**Production URL:** _______________
