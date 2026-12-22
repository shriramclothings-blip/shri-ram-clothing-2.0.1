# Shri Ram Clothing's Mobile Admin App — Deployment, Secrets, Rollback & User Guide

## 1. Deployment Steps (Backend + Firebase + Signed Android APK)

### A. Backend & Database (`backend/`)
1. **Database Migration**: Run `backend/migrations/add_mobile_admin_ecosystem.sql` (also executed automatically on server boot via `autoMigrate.js` and `broadcastMigrations.js`).
   - Adds `src_business_events`, `src_fcm_devices`, `src_mobile_refresh_tokens`, download tracking columns on `src_invoice_downloads`, and mobile RBAC permissions (`mobile.access`, `mobile.scan`, `mobile.view_stats`).
2. **Render Environment Variable**:
   - In Render Dashboard → Service → **Environment**, add `FIREBASE_SERVICE_ACCOUNT_JSON` (paste your Firebase project's Service Account JSON or its base64 string).
   - Confirm `NODE_ENV=production`, `JWT_SECRET`, `DATABASE_URL_1`, and `CLOUDINARY_*` are set.
3. **Deploy Backend**: Push `main` to GitHub (Render auto-deploys) and check `/api/mobile/auth/me` responds cleanly over `https://`.

### B. Firebase Push Setup (Required for Background & Closed-App Alerts)
1. Open [Firebase Console](https://console.firebase.google.com/) and create/open your project.
2. Add an **Android App** with exact package name:
   `com.shriramclothing.shri_ram_clothing`
3. Download **`google-services.json`** and encode it to base64 (or keep raw JSON) for GitHub Actions secret **`FIREBASE_GOOGLE_SERVICES_JSON`**.
   - Never commit `google-services.json` to Git (blocked by `.gitignore`).
4. In Firebase Console → **Project Settings → Service accounts → Generate new private key**, download the JSON and save it to Render as `FIREBASE_SERVICE_ACCOUNT_JSON`.

### C. Signed Release APK (GitHub Actions CI)
1. A permanent 4096-bit RSA release keystore was generated outside this repository. Move and back up the keystore files from:
   `C:\Users\MAYUR\.gemini\antigravity\brain\dc5e1c6d-57cf-4863-801a-463d71e98d14\scratch\signing\`
   (specifically `shriram-release.jks` and `GITHUB_SIGNING_SECRETS.txt`).
2. Add the repository secrets in **GitHub → Repository Settings → Secrets and variables → Actions** (see Section 2).
3. Push to `main` (or open **GitHub → Actions → Build & Sign Shri Ram Clothing's Android APK → Run workflow**).
4. Download the artifact **`shriram-clothings-admin-apk`** (`app-release.apk`) and install it on Android phones. Because `applicationId` (`com.shriramclothing.shri_ram_clothing`) and the keystore remain fixed, future updates install smoothly over the existing app without losing login or alert channel settings.

---

## 2. Secrets You Must Store Safely (NEVER Commit to Git)

| Secret Name | Where to Store | Purpose |
|---|---|---|
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Render Backend Env Vars | Authorizes backend FCM HTTP v1 push notifications |
| `FIREBASE_GOOGLE_SERVICES_JSON` | GitHub Actions Secret (or local untracked `android/app/google-services.json`) | Connects Android APK to your Firebase project |
| `ANDROID_KEYSTORE_BASE64` | GitHub Actions Secret + Offline Vault | Permanent release keystore (`shriram-release.jks` base64) |
| `ANDROID_KEYSTORE_PASSWORD` | GitHub Actions Secret + Password Manager | Release keystore store password |
| `ANDROID_KEY_ALIAS` | GitHub Actions Secret (`shriram_release`) | Key alias inside release `.jks` |
| `ANDROID_KEY_PASSWORD` | GitHub Actions Secret + Password Manager | Private key password |
| `JWT_SECRET` | Render Backend Env Vars | Signs mobile & web JWT access tokens |
| `CLOUDINARY_API_SECRET` | Render Backend Env Vars | Authorizes product photo uploads |

> Keep an encrypted offline backup of `shriram-release.jks` and `GITHUB_SIGNING_SECRETS.txt`. Losing the keystore means future APK updates cannot upgrade existing installations without uninstalling first.

---

## 3. Rollback Steps

If a backend or database issue occurs after deploying:
1. **Rollback Database Changes**:
   Execute `backend/migrations/rollback_mobile_admin_ecosystem.sql` against PostgreSQL. This cleanly drops `src_mobile_refresh_tokens`, `src_fcm_devices`, and `src_business_events`, and removes the added download/permission entries without altering any orders, POS sales, customers, invoices, or products.
2. **Rollback Backend Code**:
   Revert the release commit on `main` (`git revert <commit-sha> && git push`) or use Render's **Rollback to previous deploy** button.
3. **Rollback Mobile App**:
   Install the previous signed `app-release.apk` build artifact (signed with the same `shriram-release.jks`).

---

## 4. Simple User Guide (Owner & Staff)

1. **Sign In**:
   - Open **Shri Ram Clothing's** on your Android phone.
   - Enter your business **Email** and **Password**.
   - *(Default server is already pointed to `https://shri-ram-clothing-2-0-1.onrender.com`; tap **Server Settings** only if changing backend URL.)*
2. **Dashboard**:
   - View **Total Orders**, **Total Sales**, **Total Customers**, **Products**, and **Today's Online + POS totals**.
   - Switch between **Last 7 Days** and **Last 30 Days** on the **Sales Overview** chart and drag/tap any point to inspect that day's revenue.
   - Tap the **Notification Bell** anytime to view missed activity (website orders, POS bills, customer invoice downloads, low stock alerts).
3. **Orders**:
   - Filter by channel (**Website** or **POS**) or order status, search by order/invoice number or phone, and tap an order to update its status (`Confirmed`, `Processing`, `Shipped`, `Delivered`, `Cancelled`, `Refunded`).
4. **Scan & Verify**:
   - Point the camera at any **Invoice QR**, **Order Barcode**, or **Product Tag** (or type the code manually).
   - The server verifies the code live and shows whether it is **GENUINE**, **CANCELLED**, **REFUNDED**, or **NOT FOUND IN RECORDS**.
5. **Products**:
   - Search by name, 6-char ID, SKU, or barcode; filter **Low Stock** or **Out of Stock**; add/edit products and upload photos directly to the live website.
6. **Invoices & Customers (`More` tab or Home Quick Actions)**:
   - View both **Website** and **POS** invoices, see which customers downloaded an invoice and when, and download/share invoice PDFs via WhatsApp or Email.
   - **Sound Check & Sign Out**: Inside **More**, tap **Test Shop Alert & Chime** to confirm alert audio (`srk_alerts`) or **Sign Out** to revoke your session and silence alerts on that phone.
