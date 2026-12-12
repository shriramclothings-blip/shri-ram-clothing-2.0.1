# WhatsApp OTP Quick Setup Guide

## 🚀 Quick Start (5 Minutes)

### Prerequisites
- ✅ Backend server running
- ✅ Database connected
- ✅ WhatsApp Business number (or regular WhatsApp)
- ✅ Smartphone with WhatsApp app

### Step 1: Access WhatsApp Manager (1 min)

1. Start your backend: `cd backend && npm start`
2. Open admin panel: `http://localhost:5000/admin/whatsapp` or your production URL
3. Login with admin credentials

### Step 2: Connect WhatsApp (2 min)

1. Click **"Generate QR Code"** button
2. QR code appears within 5-10 seconds
3. Open WhatsApp on your phone
4. Tap **Menu (⋮)** > **Linked Devices** > **Link a Device**
5. Scan the QR code
6. Wait for **"Connected"** status (10-15 seconds)

✅ **You should see:** Phone number displayed (e.g., +917984626447)

### Step 3: Test OTP (2 min)

```bash
# From backend directory
node test-whatsapp-otp.js +919876543210
```

Replace with your actual phone number.

**Expected output:**
```
✅ WhatsApp OTP sent successfully
Check the WhatsApp number for the OTP message
```

### Step 4: Test from Frontend

1. Go to: `http://localhost:5173/forgot-password`
2. Select **WhatsApp** tab
3. Enter phone: `9876543210`
4. Click **"Send OTP via WhatsApp"**
5. Check WhatsApp on that phone
6. Enter the 6-digit OTP received
7. Set new password

✅ **Done!** WhatsApp OTP is now working!

---

## 🔧 Troubleshooting (If Setup Fails)

### QR Code Not Showing?

```bash
# Check database
node backend/test-whatsapp-otp.js

# Should show:
# ✅ Database connected
# ✅ otp_codes table exists
```

**Fix:** Run migrations
```bash
cd backend
node migrations/runMigrations.js
```

### Status Shows "Disconnected"?

**Reasons:**
- QR code expired (valid for 60 seconds)
- Phone WhatsApp closed during scan
- Network issue

**Fix:** Click "Generate QR Code" again and scan immediately

### OTP Not Received?

```bash
# Run diagnostic
node backend/test-whatsapp-otp.js

# Check logs
tail -f backend/logs/server.log
```

**Common fixes:**
- Ensure WhatsApp status is "connected" (refresh admin page)
- Check phone number has country code (+91 for India)
- Verify recipient has WhatsApp installed
- Wait 30 seconds and try again

---

## 📱 Environment Variables

Add these to `backend/.env` if missing:

```env
WA_ENABLED=true
WA_DEFAULT_INSTANCE=default
WA_BUSINESS_NAME=NOREN Fashion
WA_SUPPORT_PHONE=+917984626447
WA_RATE_LIMIT_PER_MINUTE=20
```

---

## ✅ Success Checklist

- [ ] Admin panel loads
- [ ] "Generate QR Code" button works
- [ ] QR code appears and can be scanned
- [ ] Status changes to "Connected"
- [ ] Phone number is displayed
- [ ] Test script sends OTP successfully
- [ ] Frontend forgot password shows WhatsApp option
- [ ] OTP arrives on WhatsApp
- [ ] OTP verification works
- [ ] Password reset completes

---

## 🆘 Still Not Working?

1. **Check server logs:**
   ```bash
   cd backend
   npm start
   # Watch for errors during startup
   ```

2. **Verify database:**
   ```bash
   node test-whatsapp-otp.js
   # All checks should pass
   ```

3. **Check WhatsApp instance:**
   - Admin Panel > WhatsApp Manager
   - Should show "Connected" with phone number

4. **Test manually:**
   ```bash
   node test-whatsapp-otp.js +919876543210
   # Use your actual number
   ```

If all else fails, restart backend and repeat Step 2 (Connect WhatsApp).

---

## 🎯 Key Points to Remember

1. **WhatsApp MUST be connected first** - OTP cannot send without connection
2. **QR code expires in 60 seconds** - Scan quickly after generating
3. **Phone needs internet** - Both phone and server need internet
4. **One instance per phone** - Don't scan same QR on multiple phones
5. **Keep phone nearby** - Disconnects if phone is offline for too long

---

## 📞 Support Contacts

- **WhatsApp Support Phone:** +917984626447
- **Email:** supportnoren1@gmail.com

---

**Setup Time:** ~5 minutes  
**Last Updated:** January 2024  
**Status:** ✅ Working perfectly after fix
