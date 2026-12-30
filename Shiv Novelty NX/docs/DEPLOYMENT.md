# Independent Deployment Guide — SHIV NOVELTY NX

Shiv Novelty NX deploys completely independently from the Shri Ram Clothings frontend.

## Option A: Vercel (Recommended)
1. Import the repository into Vercel as a **new project**.
2. Set **Root Directory** to `Shiv Novelty NX`.
3. Build settings:
   - Framework Preset: `Vite`
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. Environment Variables:
   - `VITE_TENANT_KEY=shiv_novelty_nx`
   - `VITE_API_URL=https://shri-ram-clothing-2-0-1.onrender.com/api`
   - `VITE_SITE_URL=https://shivnoveltynx.com` (or your live domain)
5. Deploy! `vercel.json` is already configured with SPA rewrites and security headers.

## Option B: Custom Domain Registration
After connecting your custom domain in Vercel/Netlify, add the hostname to the backend `src_domains` table so trusted origin resolution works automatically:
```sql
INSERT INTO src_domains (business_id, host, type, is_active)
SELECT id, 'your-domain.com', 'business', TRUE
FROM src_businesses WHERE tenant_key = 'shiv_novelty_nx'
ON CONFLICT (host) DO NOTHING;
```
Also optionally set `TENANT_ALLOWED_ORIGINS=https://your-domain.com` in the centralized Render backend environment variables.

## Local Development
```bash
cd "Shiv Novelty NX"
npm install
npm run dev
```
Runs at `http://localhost:5174` and proxies `/api` to `http://localhost:5000` (separate port from Shri Ram Clothings on `5173`).
