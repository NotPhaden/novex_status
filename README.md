# NOVEX Status Dashboard 2.0 — Vercel serverless

This version does not run a local Node server, Chromium, a Cloudflare Tunnel, or a permanent process on the user's PC.

## How it works

- `public/index.html` is served as the static dashboard by Vercel.
- `api/status.js` fetches `https://klar.gg/status/` from a Vercel Function and extracts the Rob Run and Spoofer statuses.
- The dashboard checks `/api/status` every 30 seconds.
- Vercel's CDN caches the API response briefly (`s-maxage=20`, with stale-while-revalidate) to reduce requests to the source.
- `api/health.js` reports whether the Vercel serverless API is deployed.

## Deploy

1. Push the contents of this folder to the GitHub repository connected to Vercel.
2. In Vercel, make sure the project root is this repository root and the framework preset is Other.
3. Deploy. No environment variables or local tunnel are required.
4. Test `https://YOUR-DOMAIN/api/health`, then `https://YOUR-DOMAIN/api/status`.

## Important limitation

This deployment is fully hosted by Vercel and does not require the user's PC to stay on. However, the upstream `klar.gg` website must permit requests from Vercel's servers. If it blocks server-to-server requests or changes its HTML, `/api/status` will return a clear error rather than showing fabricated status values. Verify the deployed endpoint before considering the integration complete.

No GitHub or Vercel changes are made by preparing this archive.
