# Shiv Novelty NX — Vercel Deployment Guide

## Fix: `"No detected services"` Error on Vercel
This error happens on Vercel's import screen because:
1. The **repository root** (`./`) has **no `package.json`** — it only has Shri Ram Clothings' legacy `vercel.json` (`"framework": null`).
2. Vercel scans the root folder first unless **Root Directory** is changed to **`Shiv Novelty NX`**.
3. Do **not** add a `services` block to the root `vercel.json`, because that would break Shri Ram Clothings' live Vercel deployment.

Use **either** Option A (GitHub auto-deploy) or Option B (1-click deploy from `Shiv Novelty NX/`).

---

## Option A — Deploy via Vercel GitHub Import (Auto-Deploy)
1. Go to **Vercel Dashboard → Add New → Project**.
2. Select GitHub repo: **`shriramclothings-blip/shri-ram-clothing-2.0.1`**.
3. **CRITICAL:** Click **Edit** next to **Root Directory**, choose **`Shiv Novelty NX`**, and click **Continue**.
   *(Once Root Directory is set to `Shiv Novelty NX`, Vercel reads `Shiv Novelty NX/package.json` and `Shiv Novelty NX/vercel.json` and detects **Vite** automatically.)*
4. If Vercel still asks you to pick a framework preset instead of auto-detecting, expand **Build and Output Settings** and set:
   - **Framework Preset:** `Vite`
   - **Install Command:** `npm install --legacy-peer-deps`
   - **Build Command:** `npm run build:production`
   - **Output Directory:** `dist`
5. Click **Deploy**.

> **Already created the project and stuck on `"No detected services"`?**
> Open that project → **Settings → General → Root Directory → Edit →** set **`Shiv Novelty NX`** → **Save** → go to **Deployments → Redeploy**.

---

## Option B — 1-Click Direct Deploy (Bypasses Monorepo Detection)
Double-click **`Shiv Novelty NX/DEPLOY_VERCEL.bat`** (or run `cd "Shiv Novelty NX" && vercel --prod`).
This builds and deploys `Shiv Novelty NX` directly to Vercel as an independent Vite project without ever touching the repository root or Shri Ram Clothings.

---

## 2. Environment Variables (Optional — Locked Defaults Already Included)
Add these in **Vercel → Project Settings → Environment Variables** (Production & Preview):

| Key | Value |
|---|---|
| `VITE_TENANT_KEY` | `shiv_novelty_nx` |
| `VITE_API_URL` | `https://shri-ram-clothing-2-0-1.onrender.com/api` |
| `VITE_BACKEND_URL` | `https://shri-ram-clothing-2-0-1.onrender.com` |
| `VITE_SITE_URL` | `https://shivnoveltynx.com` |
| `VITE_GOOGLE_CLIENT_ID` | *(same OAuth client ID as `.env.production`)* |
| `VITE_VAPID_PUBLIC_KEY` | *(same VAPID public key as `.env.production`)* |

> **Security:** Never put backend secrets (`DATABASE_URL_*`, `JWT_SECRET`, `MONITOR_SECRET`, `CLOUDINARY_API_SECRET`) in Vercel frontend env vars.

## 3. Custom Domain Setup
1. In **Vercel → Project Settings → Domains**, add:
   - `shivnoveltynx.com` (Primary)
   - `www.shivnoveltynx.com` (Redirect to primary)
2. Add the DNS records Vercel shows (`A` record `@ → 76.76.21.21` and `CNAME` `www → cname.vercel-dns.com`).
3. Ensure your domain is also active in `src_domains` on the centralized backend (CORS already allows `*.vercel.app`, `shivnoveltynx.com`, and `www.shivnoveltynx.com`).

## 4. What Is Tenant-Isolated Automatically
- Every API call sends `X-Tenant-Key: shiv_novelty_nx`.
- Social/crawler Open Graph previews (`/product/:id` for bots & `/p/:id`) rewrite to `/og/product/:id?tenant=shiv_novelty_nx` so WhatsApp/Telegram/Google show **Shiv Novelty NX** branding and product images only.
- Sitemaps (`sitemap.xml`, `sitemap-images.xml`, `sitemap_index.xml`) are generated at build time exclusively from `X-Tenant-Key: shiv_novelty_nx`.
- Service worker push resubscription sends `X-Tenant-Key: shiv_novelty_nx` directly to the Render backend.
- Deploying or redeploying **Shiv Novelty NX** on Vercel is 100% independent of **Shri Ram Clothings** (`frontend/`).
