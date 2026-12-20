# PixelMart server — agent instructions

Canonical plan: `C:\Users\RuKu\.opencode\plan\pixelmart-master-plan.md` (locked 2026-12-20). S1 landed the Express+TS skeleton (`src/app.ts` health route + `src/server.ts`, strict `tsconfig.json`, dev/build/start scripts, `.gitignore`), S2 added central typed env config (`src/config/index.ts`, fail-fast, secrets never logged), S3 added the `globalThis`-cached Mongoose connection (`src/database/index.ts`) with graceful shutdown and DB-aware health, S4 added middleware (`src/middleware/`: CORS allowlist, Helmet, secret-free logging, Stripe raw-body reservation, central error/404 JSON), S5 added the marketplace models + indexes (`src/modules/*/​*.model.ts`), and S6 added JWT verification + RBAC (`src/middleware/auth.ts`: JWKS via `jose`, DB-current role/status, guards + ownership helpers — see `README.md`); S7 (users + ImgBB proxy) is the next step. Docs mirrors (`DEVELOPMENT_ROADMAP.md`, `ARCHITECTURE.md`, `ENV_SETUP.md`) were created at C1 and are kept identical to the client repo.

## Session start (every session, both repos)

1. Read the master plan, this repo's `AGENTS.md` + `PROJECT_STATUS.md` + `ENV_SETUP.md`, then `git log --oneline -5` and `git status` in both repos.
2. State the current step, affected files, and required env vars **before** coding. If a secret is missing, stop that integration and ask the owner (master plan §7) — never create/edit `.env*` (except `.env.example` names) and never ask the owner to paste secrets in chat. S1 added a `.gitignore` covering `.env*` (with `!.env.example`); verify with `git check-ignore` before creating any real env file.
3. Implement exactly **ONE** checkpoint. No next-step work, no unrelated refactors. **Never commit or push** — hand off with the exact commit message from the master plan and `Git committed: NO`, then STOP.

## Locked decisions (do not revisit without the owner)

- Two repos (`pixelmart-client` → Vercel project 1, `pixelmart-server` → Vercel project 2); the root `PixelMart/` folder is a local workspace only, never a repo.
- Vercel only; server = Express app exported from `api/index.ts` (`vercel.json` rewrites → `/api/index`); Mongoose connection cached in `globalThis` for serverless reuse; Stripe webhook route uses the raw body.
- Auth: Better Auth inside Next.js (MongoDB adapter, JWT plugin); Express verifies JWT via JWKS from the client origin (`BETTER_AUTH_URL`). `role`/`status` are `additionalFields` with `input:false` (default `buyer`/`active`).
- Private product files = Vercel Blob (free tier, private) via short-lived client tokens; MongoDB stores only the pathname/key. ImgBB = server-side proxy only with server-only `IMGBB_API_KEY` (never `NEXT_PUBLIC_…IMGBB…`).
- Design tokens, env table, execution order: see `ARCHITECTURE.md`, `ENV_SETUP.md`, `DEVELOPMENT_ROADMAP.md` in this repo. Before writing Next.js code in the client repo, read `pixelmart-client/node_modules/next/dist/docs/` (Next.js 16 differs from training data).

## Verification (before marking any step complete)

- Server: `npx tsc --noEmit && npm run build`.
- Client: `npm run typecheck && npm run lint` (+ `build` at C5/C12/C21/C30).
- Never mark untested work complete.

## Handoff (end of every session)

Update `PROJECT_STATUS.md` (tick the step, files changed, tests + results, env needs, known issues, next step), keep roadmap copies in both repos identical, then report: completed step, files changed, dependencies added, test results, env required, issues, next step, exact commit message, `Git committed: NO`. STOP.
