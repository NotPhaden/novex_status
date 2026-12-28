# NOVEX Status — Vercel + Windows Worker

Architecture: Vercel serves the dashboard/API; a Windows worker opens the public Klar status page in a visible Chromium browser and pushes parsed status values to Vercel. Upstash Redis stores the last successful snapshot so it survives function restarts and the PC being offline.

## 1. Deploy dashboard/API to Vercel
Push the contents of this folder to GitHub and import the repository into Vercel.

Create a free Upstash Redis database (Vercel Marketplace → Upstash) and connect it to this Vercel project. Ensure these environment variables exist:
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`

Add `NOVEX_PUSH_SECRET` with a long random secret. Use the same exact value in `worker/.env`. Redeploy after adding variables.

## 2. Configure Windows worker
Open PowerShell in the deployed repository's `worker` folder:
```powershell
Copy-Item .env.example .env
notepad .env
```
Set:
- `NOVEX_VERCEL_URL` to your deployed Vercel domain, e.g. `https://your-project.vercel.app`
- `NOVEX_PUSH_SECRET` to the exact same secret as Vercel
- Keep the default source URLs initially.

Then:
```powershell
npm install
npx playwright install chromium
npm start
```
A visible Chromium window opens. If the source presents a human verification page, complete it manually in that window. Keep the worker terminal and Chromium window open.

## 3. Test
Open:
- `https://YOUR-PROJECT.vercel.app/health`
- `https://YOUR-PROJECT.vercel.app/api/status`

After the first successful worker sync, the dashboard should show the two statuses and a recent timestamp.

## Notes
- If the PC is off or the worker is stopped, the dashboard keeps the last snapshot for up to 10 days and marks it stale after 90 seconds.
- Do not publish `worker/.env`; it contains the push secret. `.gitignore` excludes it.
- Vercel cannot run a persistent visible browser. The browser worker must run on a machine that stays online for continuous updates.
- The worker tries `https://status.klar.gg/` first and `https://klar.gg/status/` as fallback. It only reads and displays product status text; it does not interact with or modify the products.
