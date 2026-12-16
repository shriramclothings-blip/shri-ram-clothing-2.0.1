# SHRI RAM CLOTHINGS — Retail POS & Store Management (Windows Desktop Application)

Official standalone Windows Desktop Point of Sale (`.EXE`) for **SHRI RAM CLOTHINGS**, connected directly to the central SHRI RAM CLOTHINGS backend and PostgreSQL database.

- **Brand:** SHRI RAM CLOTHINGS (`www.shriramclothings.in`)
- **Technology, Operations & Management Partner:** Dinesh Global Enterprise Private Limited

---

## Architecture Overview

Both **Online Store (`WEBSITE`)** and **Desktop POS (`POS`)** operate against the **single central backend** (`https://shri-ram-clothing-2-0-1.onrender.com/api` or local `http://localhost:5000/api`):

- Shared Product Catalog, Category-Aware Clothing Sizes (Letter XS–XXXXL, Numerical Waist 26–46, Custom), SKUs & Barcodes
- Real-Time Two-Way Inventory Sync via Socket.IO (`stock:updated`, `pos:sale_completed`, `order:created`) + transactional `FOR UPDATE OF v` variant locking
- Shared Customer Database, Central Orders (`sales_channel = 'POS'`), Canonical PDF Invoice Generator (`invoiceGenerator.js`), Email Delivery (Resend), and WhatsApp Delivery

---

## Installation & Running

### Option A: End-User Windows Installation
1. Locate the compiled installer in `desktop-pos/release/`:
   - **Installer:** `ShriRamClothings-POS-1.0.0-x64-nsis.exe` (creates Desktop & Start Menu shortcuts)
   - **Portable:** `ShriRamClothings-POS-Portable-1.0.0-x64.exe` (run directly without installing)
2. Launch **Shri Ram Clothings POS**.
3. Sign in with an authorized staff/cashier/manager/admin account.
4. Click **Settings -> Server Connection** only if switching between Production (`https://shri-ram-clothing-2-0-1.onrender.com`) and Local Dev (`http://localhost:5000`).

### Option B: Developer Mode
```powershell
cd desktop-pos
npm install
npm run dev
```

### Option C: Build Windows `.EXE` Installer & Portable Executable
```powershell
cd desktop-pos
npm run dist:win
```
Output files are generated in `desktop-pos/release/`.

---

## Retail Hardware & Shortcuts

### Keyboard Shortcuts (New Sale Counter)
| Shortcut | Action |
|---|---|
| `F1` | Focus Global Product / SKU / Barcode Search |
| `F2` | Focus Dedicated Barcode Input |
| `F4` | Hold Current Bill |
| `F8` | Resume Held Bill |
| `F9` or `Ctrl+Enter` | Complete Sale |
| `F10` | Preview / Print Receipt |
| `Esc` | Close Open Modal |

### Supported Hardware
- **USB Keyboard-Wedge Barcode Scanners:** Plug-and-play (suffix `Enter` automatically resolves variant & increments cart qty).
- **Thermal Receipt Printers (80mm / 58mm) & A4 Printers:** Configure default printer, paper width, copies, and auto-print under **Settings -> Hardware**.
- **Cash Drawers:** RJ11 kick triggered from **Cash Register** or automatically on cash checkout when enabled.

---

## Offline Operation & Conflict Protection
- When connectivity drops, sales can still be queued into the Windows **DPAPI encrypted local vault** (`safeStorage`).
- Upon reconnection (or manually via **Synchronization**), queued bills replay via `/api/pos/sync/batch` using UUID `idempotency_key` deduplication.
- If online sales consumed variant stock while offline, the transaction is flagged as **`CONFLICT_OUT_OF_STOCK`** rather than silently overselling, allowing manager resolution.
