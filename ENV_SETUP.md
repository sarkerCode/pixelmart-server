# PixelMart — Environment Setup

Source: master plan §7 (identical copy in both repos). **Rules:** only `NEXT_PUBLIC_*` reaches the browser; `.env.example` holds **names only** (no values) and is updated in the same step that introduces a variable; `.env*` is gitignored in each repo before first push; the owner pastes secrets **locally only, never in chat** — when a step needs a secret the agent stops and asks. Any leaked secret = rotate immediately.

## Variable table

| Variable | Lives in | Needed at | How owner gets it |
|---|---|---|---|
| `MONGODB_URI` | Server `.env` + Client `.env.local` (server-only) | S2, C5 | Atlas → Connect → Drivers (replace password) |
| `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` | Client server-only | C5 | `openssl rand -base64 32`; URL = localhost/Vercel client domain |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Client server-only | C7 | Google Cloud Console → OAuth client; redirect `<CLIENT>/api/auth/callback/google` (add prod after deploy) |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Client public | C4, C15 | localhost/Vercel URLs; Stripe Dashboard test keys |
| `CLIENT_URL`, `NODE_ENV`, `PORT` (local only) | Server `.env` | S2/S4 | Client Vercel domain (CORS + JWT issuer) |
| `IMGBB_API_KEY` | Server only (proxy, D5) | S7 | api.imgbb.com |
| `BLOB_READ_WRITE_TOKEN` | Server only | S10 | Vercel → Storage → Blob store (free) → tokens |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Server only | S14 | Stripe Dashboard (test); webhook endpoint = `<SERVER>/api/payments/webhook`, local via `stripe listen` |
| `GEMINI_API_KEY` | Server only | S17 | aistudio.google.com/apikey |

## Templates in this repo set

- `pixelmart-client/.env.example` — client names only (`MONGODB_URI`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`), all values blank.
- `pixelmart-server/.env.example` — server names only (`MONGODB_URI`, `CLIENT_URL`, `NODE_ENV`, `PORT`, `BETTER_AUTH_URL`, `IMGBB_API_KEY`, `BLOB_READ_WRITE_TOKEN`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GEMINI_API_KEY`), all values blank.

## Local setup (once the owning step lands)

1. Copy your repo's `.env.example` to `.env.local` (client) / `.env` (server) and fill values locally.
2. Confirm `git status` does **not** list your real env file (it must stay ignored); if it does, stop and fix `.gitignore` first.
3. On Vercel, set the same variables per project (Production): server `CLIENT_URL` = client domain; client `NEXT_PUBLIC_API_URL` = server domain with **no trailing slash**.
