# Shiv Novelty NX — Vercel Deployment Guide

## 1. Import Repository on Vercel
1. Go to **Vercel Dashboard → Add New → Project**.
2. Select GitHub repo: **`shriramclothings-blip/shri-ram-clothing-2.0.1`**.
3. Configure project settings:
   - **Project Name:** `shiv-novelty-nx`
   - **Framework Preset:** `Vite`
   - **Root Directory:** `Shiv Novelty NX`
   - **Install Command:** `npm install --legacy-peer-deps`
   - **Build Command:** `npm run build:production`
   - **Output Directory:** `dist`

*(All settings above are also locked in `Shiv Novelty NX/vercel.json`.)*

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
