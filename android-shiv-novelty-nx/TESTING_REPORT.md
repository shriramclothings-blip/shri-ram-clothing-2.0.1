# Testing Report — Shiv Novelty NX Business App

## Verified Live (Automated / Database / Syntax)
- **Migration `014_snnx_business_app.sql`**: Applied cleanly to all **7 Neon databases (`DB1`–`DB7`)** with `5/5 src_snnx_*` tables created and zero changes to existing Shri Ram Clothings data.
- **Backend Route Syntax**: `node --check backend/routes/snnxBusinessApp.js` and `node --check backend/server.js` passed cleanly.
- **Live DB Verification Script** (run during delivery): Verified tenant resolution (`shiv-novelty-nx` = `id=179` on `DB1`), product scan lookup, duplicate prevention, cross-tenant rejection (`X-Tenant-Key: shri_ram` rejected with `403`), and zero Shri Ram product exposure.

## Requires Android Studio / Physical Hardware (Not Runnable on Offline Windows CLI)
This environment has JDK 17 + Android SDK 34 without Gradle/Gradle cache installed, so the full APK compilation runs via **Android Studio** or the included **GitHub Actions workflow** (`.github/workflows/shiv-novelty-nx-apk.yml`).

Test checklist once built on a physical device:
- [ ] CameraX + ML Kit scanning (QR, Code 128, EAN-13, Code 39) in single & continuous mode
- [ ] Invalid / unknown barcode `NOT FOUND` banner
- [ ] Duplicate barcode assignment `409 Conflict` rejection
- [ ] Quick stock `Add` / `Reduce` / `Correct` / `Damaged` confirmation & backend ledger check
- [ ] Offline scan cache warning + queued sync via WorkManager after reconnecting
- [ ] Physical **50 mm × 25 mm** label PDF & Bluetooth TSPL2 thermal print ruler measurement
- [ ] Order packing verification rejecting wrong product & duplicate scan
- [ ] GitHub Releases signed APK update download, SHA-256 verification, and signing cert check
