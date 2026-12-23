# PixelMart server — agent instructions

Canonical plan: `C:\Users\RuKu\.opencode\plan\pixelmart-master-plan.md` (locked 2026-12-20). Done so far: S1 Express+TS skeleton + health, S2 typed env config, S3 `globalThis`-cached Mongoose connect, S4 middleware + central errors, S5 marketplace models/indexes, S6 JWT verification + RBAC (`src/middleware/auth.ts`, see `README.md`), S7 users/admin APIs + ImgBB proxy (`src/modules/user`, `src/modules/upload`), S8 category management (`src/modules/category`), S9 seller-application workflow (`src/modules/sellerApplication`), S10 seller product CRUD + Blob token, S11 admin product moderation, S12 public discovery + home feeds (`src/modules/product`), S17 Gemini recommendations (`src/modules/ai`), and S13 orders API (`src/modules/order`), and S14 Stripe payments (`src/modules/payment`), and S15 downloads + reviews (`src/modules/download`, `src/modules/review`), and S16 aggregation stats (`src/modules/stats`), S18 seed (`src/seed.ts`), S19 hardening (rate limits, 1MB JSON cap, prod CORS/trust-proxy audit), and S20 Vercel production entrypoint (`api/index.ts` + `vercel.json`) with the full README; C30 is also complete and production is live since 2026-12-23 (betterment guide §0A/0B in `C:\Users\RuKu\.opencode\plan\pixelmart-betterment-guide.md` — read it first). Docs mirrors (`DEVELOPMENT_ROADMAP.md`, `ARCHITECTURE.md`, `ENV_SETUP.md`) were created at C1 and are kept identical to the client repo.

## Session start (every session, both repos)

1. Read the master plan + betterment guide §0A/0B (`C:\Users\RuKu\.opencode\plan\pixelmart-betterment-guide.md`), this repo's `AGENTS.md` + `PROJECT_STATUS.md` + `ENV_SETUP.md`, then `git log --oneline -5` and `git status` in both repos.
2. State the current step, affected files, and required env vars **before** coding. If a secret is missing, stop that integration and ask the owner (master plan §7) — never create/edit `.env*` (except `.env.example` names) and never ask the owner to paste secrets in chat. S1 added a `.gitignore` covering `.env*` (with `!.env.example`); verify with `git check-ignore` before creating any real env file.
3. Implement exactly **ONE** checkpoint. No next-step work, no unrelated refactors. **Never commit or push** — hand off with the exact commit message from the master plan and `Git committed: NO`, then STOP.

## Locked decisions (do not revisit without the owner)

- Two repos (`pixelmart-client` → Vercel project 1, `pixelmart-server` → Vercel project 2); the root `PixelMart/` folder is a local workspace only, never a repo.
- Vercel only; server = Express app exported from `api/index.ts` (`vercel.json` rewrites → `/api/index`); Mongoose connection cached in `globalThis` for serverless reuse; Stripe webhook route uses the raw body.
- Auth: Better Auth inside Next.js (MongoDB adapter, JWT plugin); Express verifies JWT via JWKS from the client origin (`BETTER_AUTH_URL`). `role`/`status` are `additionalFields` with `input:false` (default `buyer`/`active`).
- Private product files = Vercel Blob (free tier, private) via short-lived client tokens; MongoDB stores only the pathname/key. ImgBB = server-side proxy only with server-only `IMGBB_API_KEY` (never `NEXT_PUBLIC_…IMGBB…`).
- Design tokens, env table, execution order: see `ARCHITECTURE.md`, `ENV_SETUP.md`, `DEVELOPMENT_ROADMAP.md` in this repo. Before writing Next.js code in the client repo, read `pixelmart-client/node_modules/next/dist/docs/` (Next.js 16 differs from training data).

## Production safeguards — do not harm (added 2026-12-23; full rules: betterment guide §0B)

- Live: server `https://pixelmart-server-pro.vercel.app` (client `https://pixelmart-client-pro.vercel.app`), Vercel team **`ruku1`**. Before any `vercel` command confirm that context; **never** `vercel logout`/`login`/switch account, delete/recreate projects, or change domains/env vars/Node version (24.x) without the owner explicitly instructing it in that session.
- **Vercel Git links point at template repos** (`sarkerCode/pixelmart-server-pro` / `pixelmart-client-pro`, vercel.com/new starters) — **never deploy/redeploy from the Vercel dashboard** (it would serve starter code over the live site). Source of truth is the two real repos + local folders; never push to the template repos. Owner reconnect pending (guide D6).
- Prod deploys: CLI only from this repo root, only when the owner asks for a prod deploy in that session: `vercel deploy --prod`, or `vercel build --prod --yes` then `vercel deploy --prebuilt --prod`. This folder is already linked (`.vercel/`); never re-link elsewhere. **Batch work locally and deploy once per batch, only when testing genuinely requires production — never deploy after every small step.**
- Never `vercel env pull` into the repo, never print/copy env values (names via `vercel env ls` only); keep `.vercelignore` (`.env*`, `.vercel`) intact. Prod probing is read-only GET/HEAD smoke only — no mutating calls, and never `npm run seed` with `--force` against production.
- Do not revert the deploy fixes: explicit `buildCommand`/`outputDirectory` in `vercel.json` (auto-detect fails demanding `public/`). JWT verification in `src/middleware/auth.ts` uses `node:crypto` (not jose): jose v6 is ESM-only and @vercel/node bundles to CJS, so any `import`/`require` of it fails in production with `ERR_REQUIRE_ESM` (verified 2026-12-23 via runtime logs). Keep the JWKS fetch plain (`fetch` + `AbortSignal.timeout`) and the Ed25519/ES256 checks on `crypto.verify`.

## Verification (before marking any step complete)

- Server: `npx tsc --noEmit && npm run build`.
- Client: `npm run typecheck && npm run lint` (+ `build` at C5/C12/C21/C30).
- Never mark untested work complete.

## Handoff (end of every session)

Update `PROJECT_STATUS.md` (tick the step, files changed, tests + results, env needs, known issues, next step), keep roadmap copies in both repos identical, then report: completed step, files changed, dependencies added, test results, env required, issues, next step, exact commit message, `Git committed: NO`. STOP.
