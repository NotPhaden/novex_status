# NOVEX Status — Vercel edition

This edition removes the persistent Playwright/Chromium process. Vercel runs `api/status.js` as a serverless function and fetches the configured source page when the dashboard requests an update.

## Deploy
1. Push the contents of this folder to GitHub.
2. Import the repository in Vercel.
3. In **Project → Settings → Environment Variables**, add:
   - Name: `NOVEX_SOURCE_URL`
   - Value: the complete public URL of the page containing the product statuses.
   - Environments: Production (and Preview if needed).
4. Redeploy after saving the variable.

The dashboard is served at `/`; the API is `/api/status`; health check is `/health`.

## Important limitation
This implementation can read server-rendered/public HTML. It cannot complete Cloudflare, CAPTCHA, login, or browser-only JavaScript verification. If the source page blocks server requests or renders statuses only in the browser, the source needs an official/public JSON endpoint or a separate always-on worker. Vercel serverless functions cannot keep a visible Chromium browser open or run a reliable 30-second background loop.

The function has a short in-memory cache. Each browser dashboard refresh requests current status; Vercel may run different function instances, so this is not a guaranteed shared cache.
