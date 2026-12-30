# Multi-Tenant Ecosystem Architecture — SHIV NOVELTY NX

**One Centralized Backend. Multiple Independent Businesses. Complete Data Isolation. Independent Frontend Deployments.**

## Overview

Shiv Novelty NX (`tenant_key: shiv_novelty_nx`) is a completely independent ecommerce frontend application connected to the existing centralized Shri Ram Clothings backend (`backend/`).

| Component | Shri Ram Clothings | Shiv Novelty NX | Future Tenant #3+ |
|---|---|---|---|
| Frontend Folder | `frontend/` (untouched) | `Shiv Novelty NX/` | `<New Brand>/` |
| Backend API | `backend/` (shared) | `backend/` (shared) | `backend/` (shared) |
| Database | Centralized Neon PostgreSQL | Same DB, isolated by `business_id` + RLS | Same DB, new `src_businesses` row |
| Tenant Key | `shri_ram` | `shiv_novelty_nx` | `<slug>` |
| Storage Prefix | `tenants/shri-ram/...` | `tenants/shiv-novelty-nx/...` | `tenants/<slug>/...` |
| Cache Namespace | `t:<bizId>:*` | `t:<bizId>:*` | `t:<bizId>:*` |
| AI Assistant | Legacy Shri Ram Assistant | **Shivra** (`tenantChatbotService.js`) | Tenant-configured AI |

## Defense-in-Depth Isolation Layers

1. **Tenant Resolution Middleware (`backend/middleware/tenant.js`)**
   - Priority: `Origin` domain → `Referer` domain → `Host` domain (all verified against `src_domains` & `src_businesses`) → verified `X-Tenant-Key` → legacy fallback to `shri_ram`.
   - `enforceNoTenantSpoof` rejects requests (`403`) where a client sends an `X-Tenant-Key` that conflicts with its registered domain.
   - Numeric `business_id` supplied by unverified frontend requests is **never** trusted.

2. **Authentication & Authorization (`backend/middleware/auth.js`)**
   - Verifies JWT AND checks that non-`super_admin` users belong to the resolved tenant (`src_users.business_id` or `src_tenant_memberships`).
   - Cross-tenant login attempts return `401 Invalid credentials` (no account enumeration).
   - Cross-tenant token replay returns `403 Access denied: account does not belong to this business`.

3. **Controller & Query Scoping**
   - Products (`productController.js`), Categories (`productController.js`, `adminController.js`), Cart (`cartController.js`), Wishlist/Addresses/Notifications (`userController.js`), Orders/Coupons (`orderController.js`), Banners/Sections (`homepageController.js`), Reviews (`productController.js`), Analytics/Users/Logs (`adminController.js`) all enforce `business_id = getEffectiveBusinessId(req)`.

4. **Database Row-Level Security (`backend/migrations/011_multi_tenant_isolation.sql`)**
   - Enables PostgreSQL RLS (`tenant_isolation_policy`) on all core tenant tables.
   - Replaces global unique constraints on `src_categories` and `src_coupons` with tenant-scoped composite unique indexes `(business_id, LOWER(slug))` and `(business_id, UPPER(code))`.

5. **Storage Isolation (`backend/config/cloudinary.js`, `backend/routes/homepage.js`, `backend/routes/admin.js`)**
   - Dynamically organizes uploads into `tenants/<business-slug>/products`, `/avatars`, `/banners`, `/reels`, and `/attachments`.

6. **AI Chatbot Isolation (`backend/services/tenantChatbotService.js`)**
   - Routes non-`shri_ram` tenants to a dedicated tenant-isolated AI service.
   - Prompts, product search, category lookups, and order lookups are strictly constrained by `business_id`.
   - Probing for another business's catalog triggers an explicit boundary refusal.

7. **Onboarding Future Tenants (Tenant #3+)**
   1. Insert a row into `src_businesses` with a unique `slug`, `tenant_key`, `storage_prefix`, `branding`, `policies`, `chatbot_config`, and `seo_config`.
   2. Insert domain(s) into `src_domains`.
   3. Seed categories in `src_categories` for that `business_id`.
   4. Deploy a new independent frontend setting `VITE_TENANT_KEY=<new_key>` and `VITE_API_URL=<central_backend_url>`.
