# Database Migration Guide — Multi-Tenant Isolation

## Migration File
- Forward migration: `backend/migrations/011_multi_tenant_isolation.sql`
- Rollback script: `backend/migrations/rollback_multi_tenant_isolation.sql`
- Safe runner: `backend/migrations/runMultiTenantMigration.js`

## Safety Guarantees
- 100% **non-destructive**: never drops tables or deletes existing Shri Ram Clothings data.
- 100% **idempotent**: uses `IF NOT EXISTS`, `ON CONFLICT DO NOTHING / DO UPDATE`, and safe backfill checks.
- **Backward-compatible**: preserves `src_users_email_key` so all existing `ON CONFLICT (email)` scripts continue working cleanly.
- Backfills every existing row in `src_users`, `src_categories`, `src_products`, `src_cart`, `src_wishlist`, `src_addresses`, `src_coupons`, `src_orders`, `src_reviews`, `src_notifications`, `src_banners`, `src_homepage_sections`, `src_activity_logs`, and `src_reels` to `shriramclothings`.

## How to Run (Staging First!)

1. Dry-run verification:
   ```bash
   cd backend
   node migrations/runMultiTenantMigration.js --dry-run
   ```
2. Apply migration on staging/production:
   ```bash
   cd backend
   node migrations/runMultiTenantMigration.js
   ```
3. Verify seeded tenant & categories:
   ```sql
   SELECT id, name, slug, tenant_key, storage_prefix FROM src_businesses;
   SELECT business_id, COUNT(*) FROM src_categories GROUP BY business_id;
   ```
4. Create the first Shiv Novelty NX business admin account (replace email & strong password hash):
   - Register normally through Shiv Novelty NX (`/register`) with the `X-Tenant-Key: shiv_novelty_nx` header.
   - Promote ONLY that account to `business_owner` scoped to Shiv Novelty NX:
     ```sql
     UPDATE src_users
     SET role = 'business_owner',
         business_id = (SELECT id FROM src_businesses WHERE tenant_key = 'shiv_novelty_nx')
     WHERE LOWER(email) = LOWER('<admin-email>');

     UPDATE src_tenant_memberships
     SET role = 'business_owner'
     WHERE user_id = (SELECT id FROM src_users WHERE LOWER(email) = LOWER('<admin-email>'))
       AND business_id = (SELECT id FROM src_businesses WHERE tenant_key = 'shiv_novelty_nx');
     ```

## Rollback Strategy
If rollback is ever required:
```bash
psql "$DATABASE_URL_1" -f backend/migrations/rollback_multi_tenant_isolation.sql
```
This disables RLS policies and removes only the new helper tables without removing any existing Shri Ram Clothings business data.
