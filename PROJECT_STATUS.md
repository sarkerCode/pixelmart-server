# PixelMart Server — PROJECT_STATUS

Last updated: 2026-12-20 (C1 session). Canonical plan: `C:\Users\RuKu\.opencode\plan\pixelmart-master-plan.md`. Read this file + `pixelmart-client/PROJECT_STATUS.md` at every session start.

## Last completed

- **C1 (docs only, in the client repo)** — `docs(client): add handoff docs env template and status tracker` (implemented, **not committed** — `Git committed: NO`). This repo received docs-only mirrors at C1 (below); **no server code exists yet**.
- Before C1: only the placeholder commit `9cc9d71 first commit` (3 empty tracked files: `.env.example`, `AGENTS.md`, `PROJECT_STATUS.md`; remote `https://github.com/sarkerCode/pixelmart-server.git`).

## Next checkpoint

- **S1** — `chore(server): initialize express typescript backend`: Express+TS strict modular (`src/config,database,modules,middleware,utils,types`, `app.ts`/`server.ts`), health `GET /api/health`, scripts dev/build/start, `.gitignore` (`.env*`, node_modules, dist). Verify server boots + health 200. Do S1 only; stop after it.

## Step checklist

- [ ] S1 — init Express+TS backend + health + `.gitignore`
- [ ] S2 — typed env config + validation, `.env.example` ⚠️ owner: `MONGODB_URI`
- [ ] S3 — Mongoose `globalThis`-cached connect, health reflects DB
- [ ] S4 — CORS allowlist, security headers, logging, central error/404 JSON
- [ ] S5 — models + indexes
- [ ] S6 — JWT (JWKS/`jose`) + RBAC middleware (depends C5 live)
- [ ] S7 — users/admin + ImgBB proxy ⚠️ `IMGBB_API_KEY`
- [ ] S8 — categories API
- [ ] S9 — seller application workflow
- [ ] S10 — seller products + Blob token endpoint ⚠️ gate: `BLOB_READ_WRITE_TOKEN`
- [ ] S11 — admin product moderation
- [ ] S12 — public discovery + home feeds
- [ ] S13 — orders with server price validation
- [ ] S14 — Stripe checkout + webhook ⚠️ Stripe secrets
- [ ] S15 — secure downloads + reviews
- [ ] S16 — aggregation dashboard statistics
- [ ] S17 — Gemini AI recommendations ⚠️ `GEMINI_API_KEY` (before C11)
- [ ] S18 — dev-guarded seed + index verification
- [ ] S19 — hardening (zod, RBAC/ownership audit, rate limits, prod CORS)
- [ ] S20 — Vercel entrypoint (`api/index.ts`, `vercel.json`) + README

Full scope + commit messages: `DEVELOPMENT_ROADMAP.md`.

## Files changed at C1 (docs-only mirrors; S1 not started)

- `AGENTS.md` — was 0 bytes; now server agent instructions (master workflow, locked decisions, verification, handoff). Client `AGENTS.md` keeps its Next.js-16 block verbatim plus the same workflow.
- `PROJECT_STATUS.md` — this tracker (was 0 bytes).
- `DEVELOPMENT_ROADMAP.md`, `ARCHITECTURE.md`, `ENV_SETUP.md` — byte-identical copies of the client-repo canonical docs (SHA-256 verified equal across both repos at C1).
- `.env.example` — was empty; now server env **names only**, all values blank (master plan §7: `MONGODB_URI, CLIENT_URL, NODE_ENV, PORT, BETTER_AUTH_URL, IMGBB_API_KEY, BLOB_READ_WRITE_TOKEN, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, GEMINI_API_KEY`).

## Tests + results (C1)

- No server code exists, so `npx tsc --noEmit && npm run build` is **not applicable** until S1 (never mark untested work complete — S1 must boot + health-200 before being ticked).
- Client verification at C1: `npm run typecheck` exit 0, `npm run lint` exit 0 (run in `pixelmart-client/`).
- No dependencies added at C1.

## Env needs

- C1 needed **no secret values** — `.env.example` contains names only. Owner must never paste secrets in chat.
- **Do not create `pixelmart-server/.env` until S1 adds `.gitignore`** — right now a real env file here would NOT be git-ignored.
- Upcoming gates: S2 `MONGODB_URI`, S6 needs C5 JWT live (`BETTER_AUTH_URL` = client origin), S7 `IMGBB_API_KEY`, S10 `BLOB_READ_WRITE_TOKEN`, S14 Stripe keys, S17 `GEMINI_API_KEY`.

## Known issues

- Discrepancy vs master plan §1: the plan audited this repo as not-a-git-repo with no code; it is now a pushed git repo (`9cc9d71 first commit`) containing only empty placeholders. S1 owns the real init; the placeholder commit does not count as S1.
- No `.gitignore` in this repo yet (S1 owns it) — see env warning above.
- Root `PixelMart/` workspace md files are now 2-line pointers to the in-repo canonical docs (root is never a git repo).

## Handoff

- Exact commit message for the C1 step: `docs(client): add handoff docs env template and status tracker`
- `Git committed: NO` (owner commits; this repo's docs mirrors will show as modified/untracked in `git status`).
- Next step: S1 only, then STOP.
