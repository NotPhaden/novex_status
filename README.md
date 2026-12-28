# NOVEX Status Proxy 1.3.0

NOVEX-branded status dashboard for Rob Run and Novex Spoofer.

## Local setup (Windows PowerShell 5.1)

Requirements: Node.js 18+.

```powershell
npm install
npx playwright install chromium
$env:NOVEX_SOURCE_URL = Read-Host "Enter the status page URL"
npm start
```

Open `http://localhost:3000`.

The source URL is configured through the `NOVEX_SOURCE_URL` environment variable and is not embedded in the public dashboard or API response. Keep any real `.env` or deployment secrets out of Git.

The local app uses a persistent, visible Chromium browser profile so a user can complete any interactive verification in that browser. Do not close the browser while NOVEX is running.

## GitHub

Create a repository, preferably private if you do not want to publish implementation details. Then:

```powershell
git init
git add .
git commit -m "NOVEX status dashboard"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
git push -u origin main
```

## Hosting note: Vercel

This exact runtime is designed for a persistent local Windows process. It launches a visible Chromium window, stores a persistent browser profile on disk, and runs a long-lived 30-second polling loop. Vercel Functions are serverless and do not provide that persistent visible browser/profile model. Deploying this unchanged to Vercel will not keep the sync working.

Before deploying to Vercel, the sync worker must be moved to an always-on host or redesigned around a supported remote browser/data source. Do not deploy the current `server.js` as a Vercel Function and assume the sync will work.

## Privacy and branding

The public dashboard uses NOVEX product names and does not display the upstream source. The upstream URL remains a runtime configuration value. The dashboard does not claim that NOVEX operates or owns the upstream status service.
