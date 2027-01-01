# Shiv Novelty NX — Android Business Management App

Native **Kotlin + Jetpack Compose + Material 3** business control app exclusively for **Shiv Novelty NX**, connected directly to the existing centralized multi-tenant backend (`https://shri-ram-clothing-2-0-1.onrender.com/api/`).

## Features Included
- **Monochromatic Industrial UI** (`#0B0B0C` black, `#FFFFFF` cards, `#F4F4F5` grey canvas — zero gradients/neon/emojis).
- **CameraX + ML Kit Barcode & QR Scanner** (QR, Code 128, Code 39, EAN-13, EAN-8, UPC-A, UPC-E, ITF), flashlight, camera switch, single/continuous scan mode, manual SKU/barcode input, duplicate scan debounce, session history, and **20-field Instant Product Verification Sheet**.
- **Controlled Quick Stock Actions** (`Add`, `Reduce`, `Correct`, `Damaged`) with explicit confirmation dialog, immutable backend audit trail (`src_snnx_inventory_txns`), and conflict-safe Room + WorkManager offline queue (`clientTxnId` idempotency).
- **Exact 50 mm × 25 mm Label Studio** (`Combined`, `Barcode Only`, `QR Only`), live preview, exact physical-dimension PDF export (`142 × 71 pt`, zero A4 scaling), and **Bluetooth TSPL2** thermal printing.
- **Dashboard, Products, Inventory, Orders (with Barcode Packing Verification), Customers, Invoices, Notifications/Alerts, AI Business Assistant, Physical Inventory Audit Mode, and GitHub Releases Signed APK Updater** (SHA-256 + signing certificate check).
- **Strict Tenant Isolation**: `X-Tenant-Key: shiv_novelty_nx` is locked into `BuildConfig` and OkHttp interceptor — zero tenant switcher, zero Shri Ram Clothings data.

## Build in Android Studio
1. Open **`android-shiv-novelty-nx/`** in Android Studio Ladybug+ (JDK 17).
2. Let Gradle sync (downloads Compose, CameraX, ML Kit, ZXing, Room, WorkManager, Retrofit).
3. Run on a physical Android phone (`minSdk 24`) to test live camera scanning & Bluetooth thermal printers.

## Automated Signed Release APK (GitHub Actions)
Add these 4 repository secrets in **GitHub → Settings → Secrets and variables → Actions**:
- `SNNX_ANDROID_KEYSTORE_BASE64` (base64 of your `.jks` keystore)
- `SNNX_ANDROID_KEYSTORE_PASSWORD`
- `SNNX_ANDROID_KEY_ALIAS`
- `SNNX_ANDROID_KEY_PASSWORD`

Run **Actions → Build & Release Shiv Novelty NX Business Android APK → Run workflow**. It signs the APK, computes `.sha256`, and publishes a `snnx-v<version>` GitHub Release that the app's built-in updater verifies and installs safely.
