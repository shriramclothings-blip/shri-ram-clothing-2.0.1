# SHRI RAM CLOTHINGS — Enterprise POS, Central Inventory & Multi-Device System

## 1. Architecture Summary

**One Centralized Infrastructure** serves both `www.shriramclothings.in` (Online Website) and all **Windows Desktop POS Terminals (`SRC-POS-XXXXXX`)**:

- **Central Backend (`backend/`):** Express + PostgreSQL + Socket.IO + Cloudinary + Resend Email + WhatsApp + PDFKit Invoice Generator.
- **Database Migration:** [upgrade_enterprise_pos_v2.sql](../backend/migrations/upgrade_enterprise_pos_v2.sql) extends central tables cleanly without creating any secondary inventory database:
  - `src_products` + `src_product_variants` + `src_variant_inventory_history` + `src_store_variant_stock`
  - `src_stock_transfers`, `src_stock_reservations`, `src_pos_counters`
  - `src_pos_devices` (`device_code` `SRC-POS-000001`, permanent DPAPI-stored `installation_id`, OS/CPU/RAM/storage telemetry, counter/store/employee mapping, server-verified `api_key_hash`)
  - `src_device_installations`, `src_device_activations`, `src_device_telemetry`, `src_employee_device_assignments`
  - `src_app_releases`, `src_app_download_events`, `src_app_update_logs`
  - Granular permissions in `src_permissions` & `src_role_permissions` (`store_manager`, `inventory_manager`, `cashier`, `auditor`, `admin`, `super_admin`).

---

## 2. Key API Endpoints

### Enterprise Product & Inventory (`/api/pos/enterprise/*`)
- `GET /api/pos/enterprise/meta` — Categories, brands, suppliers, stores, warehouses & category size presets
- `GET /api/pos/enterprise/products` — Central catalog across all publishing statuses
- `POST /api/pos/enterprise/products` — Direct product creation with Cloudinary multipart upload (`images[]`), variants (`letter`, `numerical_waist`, `footwear`, `custom`), & publish control (`draft` / `publish`)
- `PATCH /api/pos/enterprise/products/:id/publish` — `publish`, `draft`, `hide`, `archive`
- `GET /api/pos/enterprise/inventory/dashboard` — Stock KPIs, valuation, low stock alerts, transfers, reservations & movement ledger
- `POST /api/pos/enterprise/inventory/adjust` — Atomic `add`, `reduce`, `damaged`, `return`, or `set_threshold` with automated low-stock notifications
- `POST /api/pos/enterprise/inventory/transfers` & `/:id/complete` — Store-to-Store / Warehouse-to-Store transfers
- `POST /api/pos/enterprise/inventory/reservations` & `/:id/release` — Variant stock reservations

### Multi-Device Identity, Admin Controls, Counters & Distribution
- `POST /api/pos/enterprise/devices/auto-register` — First-launch registration issuing unique `SRC-POS-XXXXXX` in `pending` state + bcrypt-hashed credential
- `POST /api/pos/enterprise/devices/heartbeat` — Telemetry & server-side approval/update enforcement
- `GET /api/pos/enterprise/devices` & `/:id` — Device fleet list, specs, sales, inventory ops & audit trail
- `POST /api/pos/enterprise/devices/:id/control` — Admin actions: `approve`, `reject`, `activate`, `suspend`, `revoke` (invalidates server credentials immediately), `rename`, `assign`, `reset`, `force_sync`, `require_update`
- `GET/POST/PUT /api/pos/enterprise/counters` — Store counter hierarchy with duplicate-counter lock
- `GET /api/pos/enterprise/distribution/analytics` — Separate Software Downloads vs. Installations vs. Activations analytics
- `GET /api/pos-releases/latest` & `GET /api/pos-releases/download/:id` — Public tracked `.EXE` download & staged update endpoint
- `GET/POST/PUT /api/pos/enterprise/releases` — Publish verified releases, configure mandatory updates & rollout stages

---

## 3. Code-Signed Windows Installer & Update Security
- Windows installer (`ShriRamClothings-POS-Setup-1.0.0-x64.exe`) and Portable executable (`ShriRamClothings-POS-Portable-1.0.0-x64.exe`) are generated via `npm run dist:win` inside `desktop-pos/`.
- Production signing setup: configure `CSC_LINK` (`.pfx` EV/OV Authenticode certificate path) and `CSC_KEY_PASSWORD` in Windows CI/build environment before `npm run dist:win`, then record the build's SHA-512 checksum and mark `signature_verified = true` in **Admin Panel -> Application Updates**.
- Electron `electron-updater` verifies Authenticode signatures and SHA-512 checksums automatically before applying updates.
