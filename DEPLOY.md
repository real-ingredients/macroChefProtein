# MacroChef — Fly.io Deployment Guide

## Prerequisites
- Node.js 20+
- [flyctl](https://fly.io/docs/hands-on/install-flyctl/) installed

## First-time Setup

```bash
# 1. Install flyctl and log in
brew install flyctl        # macOS
# or: curl -L https://fly.io/install.sh | sh  (Linux)
flyctl auth login

# 2. Create the app on Fly.io (run once)
flyctl launch --no-deploy

# 3. Set secrets (never commit these!)
flyctl secrets set GEMINI_API_KEY=your_gemini_key_here
flyctl secrets set VITE_FIREBASE_API_KEY=your_firebase_api_key
flyctl secrets set VITE_FIREBASE_AUTH_DOMAIN=yourproject.firebaseapp.com
flyctl secrets set VITE_FIREBASE_PROJECT_ID=your_project_id
flyctl secrets set VITE_FIREBASE_STORAGE_BUCKET=yourproject.appspot.com
flyctl secrets set VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
flyctl secrets set VITE_FIREBASE_APP_ID=your_app_id

# 4. Deploy!
flyctl deploy
```

## Subsequent Deploys

```bash
flyctl deploy
```

## Local Development

```bash
# Copy env example and fill in your values
cp .env.example .env

# Terminal 1 — Run the Express server (handles /api/gemini)
npx tsx server.ts

# Terminal 2 — Run Vite dev server (proxies /api to Express)
npm run dev
```

## After Deploying — SEO Steps

1. Go to [Google Search Console](https://search.google.com/search-console)
2. Add your property: `https://macrochef.fly.dev`
3. Submit your sitemap: `https://macrochef.fly.dev/sitemap.xml`
4. Update the URLs in `public/robots.txt` and `public/sitemap.xml` to match your actual Fly.io app name
