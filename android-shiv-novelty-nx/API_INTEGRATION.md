# Shiv Novelty NX Business App — API Integration Map

All requests MUST send `X-Tenant-Key: shiv_novelty_nx` and `Authorization: Bearer <JWT>`.
Base URL: `https://shri-ram-clothing-2-0-1.onrender.com/api/`

## Reused Centralized Endpoints
| Feature | Method & Path |
|---|---|
| Staff Login | `POST /mobile/auth/login` |
| Current User | `GET /mobile/auth/me` |
| Products Search | `GET /mobile/products?search=` |
| Orders List | `GET /mobile/orders?status=` |
| Order Status Update | `PATCH /mobile/orders/:id` |
| Customers | `GET /mobile/customers` |
| Invoices | `GET /mobile/invoices` |
| Invoice PDF | `GET /mobile/invoices/:id/pdf` |

## New Tenant-Isolated Business App Endpoints (`/api/snnx-app`)
| Feature | Method & Path | Notes |
|---|---|---|
| Instant Scan Verify | `GET /snnx-app/scan/:code?mode=single\|continuous` | Checks barcode, QR, SKU, product_code, ID, and variants; logs to `src_snnx_scan_logs` |
| Scan History | `GET /snnx-app/scan-history` | Staff audit history |
| Atomic Stock Action | `POST /snnx-app/inventory/action` | `add`, `reduce`, `correct`, `transfer`, `mark_damaged`, `mark_returned`, `reserve`, `release_reserved`; idempotent `client_txn_id` |
| Inventory Overview | `GET /snnx-app/inventory/overview` | Totals, low/out items, recent txns |
| Product Timeline | `GET /snnx-app/products/:id/timeline` | Full movement ledger |
| Generate Codes | `POST /snnx-app/codes/generate` | Unique `SNX...` barcode + opaque `SNXQ-...` QR ID |
| Assign Codes | `POST /snnx-app/codes/assign` | Duplicate check + `src_snnx_code_history` audit |
| Duplicate Detector | `GET /snnx-app/duplicates` | Duplicate SKU/barcode report |
| Physical Audit | `POST /snnx-app/audit/submit` & `GET /snnx-app/audit/history` | Discrepancy report only (never overwrites stock) |
| Packing Verification | `POST /snnx-app/orders/:id/verify-pack` | Rejects wrong item & duplicate scan |
| Dashboard KPIs | `GET /snnx-app/dashboard?range=today\|yesterday\|7d\|30d\|month` | Live orders, revenue trend, inventory value |
| Smart Alerts | `GET /snnx-app/alerts` | Orders, low/out stock, system updates |
| AI Assistant | `POST /snnx-app/ai/ask` | Live PostgreSQL-grounded answers |
| Staff Activity | `GET /snnx-app/staff-activity` | Combined scan + stock feed |
| APK Release Check | `GET /snnx-app/releases/latest` | GitHub Releases `snnx-v*` + SHA-256 |

## Migration Applied
`backend/migrations/014_snnx_business_app.sql` — applied across all **7 Neon databases (`DB1`–`DB7`)** (`5/5 src_snnx_*` tables confirmed).
