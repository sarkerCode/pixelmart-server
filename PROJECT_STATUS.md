# PixelMart Server — PROJECT_STATUS

Last updated: 2026-12-20 (C5 session sync). Canonical plan: `C:\Users\RuKu\.opencode\plan\pixelmart-master-plan.md`. Read this file + `pixelmart-client/PROJECT_STATUS.md` at every session start.

## Last completed

- **C5** (client) — `feat(client): integrate better auth with mongodb adapter` (`16ce6b3` in `pixelmart-client`: Better Auth server (Mongo adapter, email/password, JWT plugin, role/status `input:false` defaults), `[...all]` route, JWT client plugin; live-verified sign-up defaults + `/api/auth/token` + `/api/auth/jwks`, stored `_id` is ObjectId-kind). See client `PROJECT_STATUS.md`.
- **C4** (client) — `feat(client): add api layer providers and global state pages` (`9d2dcde` in `pixelmart-client`: typed `lib/api.ts` + `ApiError`, shared types, QueryClient/Toaster providers, global loading/error/not-found, `/unauthorized`).
- **C3** (client) — `feat(client): add public and dashboard app shells` (`4931660` in `pixelmart-client`: public Navbar/Footer route-group shell, dashboard sidebar/topbar shell, static About/Contact/Privacy/Terms; typecheck/lint/build pass).
- **S5** — `feat(server): add marketplace models and indexes` (`aac6b09`: 7 models/interfaces in `src/modules/*/​*.model.ts` + plan indexes created and verified on Atlas).
- **S4** — `feat(server): add middleware and central error handling` (`95867dc`: CORS allowlist, Helmet, secret-free logging, JSON + Stripe raw-body reservation, central error/404 JSON; 16/16 live HTTP checks passed).
- **S3** — `feat(server): connect mongodb via mongoose` (`e7f62e7`: `globalThis`-cached connection, graceful shutdown, DB-aware `/api/health`; verified live against Atlas).
- **S2** — `chore(server): add env config and validation` (`1953978`: central typed `src/config/index.ts` via dotenv, fail-fast startup validation; owner provided `MONGODB_URI` in the gitignored server `.env` — value never read/printed by the agent).
- **C2** (client) — `feat(client): establish brand design system and ui primitives` (`adbfee9` in `pixelmart-client`: Plan-3 tokens + dark navy theme, Inter, 11 shadcn primitives, framer-motion/recharts/sonner/zod/react-query/better-auth deps; typecheck+lint pass). See client `PROJECT_STATUS.md`.
- **S1** — `chore(server): initialize express typescript backend` (implemented, verified, and committed in this session per owner instruction "now commit it and go further"; see `git log` for the hash).
- **C1** — `docs(client): add handoff docs env template and status tracker` (client `17d3c30`; this repo's docs mirror `6f24707` `docs(server): add handoff docs env template and status tracker`).
- Before C1: only the placeholder commit `9cc9d71 first commit` (3 empty tracked files: `.env.example`, `AGENTS.md`, `PROJECT_STATUS.md`; remote `https://github.com/sarkerCode/pixelmart-server.git`).

## Next checkpoint

- **S6** — `feat(server): add jwt verification and rbac middleware` (per master execution order `… → C5 → S6 → S7 → …`): `verifyToken` via JWKS (`jose`, issuer = client origin/`BETTER_AUTH_URL`), `verifyAdmin/verifySeller/verifyBuyer`, blocked-user 403, ownership helpers; verify with a real C5 token. Ensure server `.env` `CLIENT_URL` matches the client's `BETTER_AUTH_URL` origin (issuer) and that `BETTER_AUTH_URL` is set server-side if used as issuer — both are name-only checks, values never printed.

## Step checklist

- [x] S1 — init Express+TS backend + health + `.gitignore`
- [x] S2 — typed env config + validation, `.env.example` (owner `MONGODB_URI` provided locally)
- [x] S3 — Mongoose `globalThis`-cached connect, health reflects DB
- [x] S4 — CORS allowlist, security headers, logging, central error/404 JSON
- [x] S5 — models + indexes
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

## Files changed at S5

- `src/modules/user/user.model.ts` — `IUser` + `User` on **collection `"user"`** (Better Auth mirror, same `_id`): name, email (lowercased, no unique/index declared — Better Auth owns that collection's indexes), image?, phone?, bio?, `role` enum buyer|seller|admin default buyer, `status` enum active|blocked default active, timestamps.
- `src/modules/category/category.model.ts` — `ICategory`: unique trimmed `name`, `isActive` default true, timestamps. (Minimal by design; S8 can extend if its admin form needs more.)
- `src/modules/product/product.model.ts` — `IProduct`: name, description, shortDescription?, images[] (ImgBB previews), `status` pending|approved|rejected|archived default pending, sellerId/categoryId refs, price≥0, discountPrice≥0, tags[], fileType (lowercased), fileSize (integer bytes ≥1), storageKey (Blob pathname), totalSales/avgRating/ratingCount defaults 0, rejectionReason?, timestamps. Indexes: `{status,categoryId}`, `{price}`, `{totalSales:-1}`, `{createdAt:-1}`, `{sellerId}`, text `{name,description,tags}`.
- `src/modules/order/order.model.ts` — `IOrder` + `IOrderItem` snapshot (`_id:false` subdocs: productId, sellerId, price, quantity default 1): buyerId ref, subtotal/discount/total, `paymentStatus` pending|paid|failed, `orderStatus` pending|completed|cancelled, paidAt?, timestamps. Index `{buyerId, createdAt:-1}`.
- `src/modules/payment/payment.model.ts` — `IPayment`: orderId ref, unique transactionId (webhook idempotency), gateway enum [stripe] default stripe, amount≥0, status pending|paid|failed, validatedAt?, timestamps.
- `src/modules/review/review.model.ts` — `IReview`: buyerId/productId refs, integer rating 1–5, comment, timestamps. Unique `{buyerId,productId}` + `{productId}` index.
- `src/modules/sellerApplication/sellerApplication.model.ts` — `ISellerApplication`: userId ref, storeName, storeDescription, status pending|approved|rejected default pending, reason?, timestamps, `{userId,status}` index (extra beyond plan list, serves the S9 duplicate-pending check).
- `src/modules/.gitkeep` removed (dir now has real feature folders). `AGENTS.md` sequencing updated (S5 done, C3 next).
- Field-placement notes (later steps own the behavior): `discountPrice < price` is enforced in the S10 write path + C22 form (Mongoose 9 schema typing rejected the cross-field validator; schema keeps `min:0`); `shortDescription`/`images`/`ratingCount` support C13/C22/S15; `quantity`/`paidAt` support C24/S16. Model consts use a `mongoose.models.X ?? model(...)` guard for serverless reload safety.

History — files changed at S4:

- `src/middleware/cors.ts` — `corsMiddleware` (cors package): exact `CLIENT_URL` origin allowlist (normalized via `URL.origin`) + any localhost http origin when `NODE_ENV !== production`; no-Origin requests pass; everything else → `ApiError(403, "Origin not allowed by CORS")`. `credentials: true`, methods GET/POST/PUT/PATCH/DELETE/OPTIONS, headers Content-Type/Authorization. Never `*`.
- `src/middleware/security.ts` — `securityHeaders` = `helmet()` defaults.
- `src/middleware/logger.ts` — `requestLogger`: on finish logs `METHOD path status durationms` only (path excludes query; headers/bodies never logged).
- `src/middleware/errorHandler.ts` — `notFoundHandler` → 404 `{success:false,message:"Route not found: METHOD path"}`; `errorHandler` → JSON parse failures 400 `Invalid JSON body`, `ApiError` its status/message, anything else logged by error **name only** + generic 500 `Internal server error`; `headersSent` delegates to `next(err)`.
- `src/utils/ApiError.ts` — operational `ApiError extends Error` with `statusCode` (replaces `src/utils/.gitkeep`; `src/middleware/.gitkeep` also removed now that the dir has real files).
- `src/app.ts` — pipeline order: `x-powered-by` disabled → Helmet → CORS → logger → **Stripe raw-body reservation** `express.raw({type:"application/json"})` mounted at `/api/payments/webhook` *before* `express.json()` (S14 registers the handler there; the JSON parser must never consume that path) → health route → 404 → central error handler.
- `package.json` / `package-lock.json` — added `cors` ^2.8.6, `helmet` ^9.0.0 (runtime), `@types/cors` ^2.8.19 (dev).
- `AGENTS.md` — sequencing sentence updated (S4 done, S5 next).

History — files changed at S3:

- `src/database/index.ts` — Mongoose connection module (new; replaces `src/database/.gitkeep`): `globalThis._pixelmartMongooseCache` holds `{promise, conn}` so cold starts/concurrent callers share one connection (serverless-safe, D2). `connectDB()` returns the cached conn/promise and clears the promise on failure so retry is possible; failures throw a generic `Failed to connect to MongoDB` (raw driver errors may embed connection details and are never logged). `disconnectDB()` clears cache + `mongoose.disconnect()`. `getDatabaseState()` maps `readyState` → `connected|connecting|disconnecting|disconnected`.
- `src/app.ts` — `/api/health` now reflects DB state: 200 `{success:true,data:{status:"ok",database:"connected",timestamp}}` only when connected, otherwise 503 `{success:false,data:{status:"degraded",database:<state>,timestamp}}`.
- `src/server.ts` — `start()` connects DB **before** listening (exit 1 with a secret-free message on failure), logs generic `Connected to MongoDB`, then registers `process.once` SIGINT/SIGTERM graceful shutdown: close HTTP server → `disconnectDB()` → exit 0 (double-signal guarded).
- `package.json` / `package-lock.json` — added `mongoose` ^9.13.6.
- `AGENTS.md` — sequencing sentence updated (S3 done, S4 next).

History — files changed at S2:

- `src/config/index.ts` — central typed env (new; replaces `src/config/.gitkeep`). Loads `.env` via dotenv (`quiet: true`), exports frozen `env: Env`. Required at boot: `MONGODB_URI` (non-empty, `mongodb://|mongodb+srv://` prefix). Defaulted: `NODE_ENV=development` (enum-checked), `PORT=5000` (1–65535). Format-checked if present: `CLIENT_URL`, `BETTER_AUTH_URL` (valid URLs). Optional typed fields for later steps: `IMGBB_API_KEY`, `BLOB_READ_WRITE_TOKEN`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `GEMINI_API_KEY` (each owning step enforces presence at use). All errors name variables/formats only — values (let alone secrets) are never logged or included in messages.
- `src/server.ts` — listens on validated `env.port` (no direct `process.env` reads remain).
- `package.json` / `package-lock.json` — added `dotenv` ^18.0.10.
- `.gitignore` — already correct from S1 (`.env*` + `!.env.example`); the owner's real `.env` verified ignored (`!! .env`). `.env.example` already listed all server names from C1 — unchanged at S2.
- `AGENTS.md` — updated stale S1/C2 sequencing sentence to reflect S2 done / S3 next.

History — files changed at S1:

- `package.json` / `package-lock.json` — `pixelmart-server` 0.0.1, CommonJS; scripts `dev` (`tsx watch src/server.ts`), `build` (`tsc`), `start` (`node dist/server.js`), `typecheck` (`tsc --noEmit`). Runtime dep: `express` ^5.3.0. Dev deps: `typescript` ^5 (pinned to 5.9.3 — TS 7 removed `moduleResolution: node`), `@types/express`, `@types/node`, `tsx`.
- `tsconfig.json` — strict, ES2022, commonjs, `rootDir: src`, `outDir: dist`.
- `src/app.ts` — Express app with `GET /api/health` → 200 `{success:true,message:"PixelMart server is healthy",data:{status:"ok",timestamp}}`. No other middleware/routes (S4 owns those).
- `src/server.ts` — listens on `process.env.PORT || 5000` (typed central env config is S2).
- `src/{config,database,modules,middleware,utils,types}/.gitkeep` — modular skeleton dirs, intentionally empty until their owning steps.
- `.gitignore` — `node_modules/`, `dist/`, `.env*` with `!.env.example`, logs, `.vercel/`.
- `AGENTS.md` — updated outdated "no code yet / pre-S1 .gitignore" notes to reflect S1.

History — files changed at C1 (docs-only mirrors; committed as `6f24707`):

- `AGENTS.md` — was 0 bytes; now server agent instructions (master workflow, locked decisions, verification, handoff). Client `AGENTS.md` keeps its Next.js-16 block verbatim plus the same workflow.
- `PROJECT_STATUS.md` — this tracker (was 0 bytes).
- `DEVELOPMENT_ROADMAP.md`, `ARCHITECTURE.md`, `ENV_SETUP.md` — byte-identical copies of the client-repo canonical docs (SHA-256 verified equal across both repos at C1).
- `.env.example` — was empty; now server env **names only**, all values blank (master plan §7: `MONGODB_URI, CLIENT_URL, NODE_ENV, PORT, BETTER_AUTH_URL, IMGBB_API_KEY, BLOB_READ_WRITE_TOKEN, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, GEMINI_API_KEY`).

## Tests + results (S5)

- `npx tsc --noEmit` — exit 0 (after removing the discountPrice cross-field validator Mongoose 9 typing rejected; see Files). `npm run build` — exit 0.
- Offline validation harness (temp script outside repo, deleted after; in-memory docs only, no writes): defaults (user buyer/active + email lowercased, category isActive, product pending/0s, order pending/pending, payment stripe/pending, application pending), valid docs pass, negative price rejected, review rating 6 and 4.5 rejected / 5 passes — all PASS. `User.collection.collectionName === "user"` PASS.
- Live Atlas harness (same temp script): connected, ran `createIndexes()` for Category/Product/Order/Payment/Review/SellerApplication (User skipped — Better Auth will own `user` indexes at C5), then asserted index keys from `collection.indexes()`: product status+category/price/-totalSales/-createdAt/sellerId, order buyerId+createdAt, review unique buyer+product + productId, payment unique transactionId, category unique name, sellerApplication userId+status — all PASS; clean disconnect PASS. One harness assertion (text-index key shape) FAILed due to the assertion's wrong assumption (`key.name==="text"`), so index metadata was inspected directly: text index present as `name_text_description_text_tags_text` with `key:{_fts:"text",_ftsx:1}` and `weights:{name:1,description:1,tags:1}` — i.e. the index itself is correct; the harness check was wrong, not the schema.
- First harness run failed fast with `MONGODB_URI is required` because it ran from the workspace root (no `.env` there); rerun with cwd = server dir passed the connection/index checks. Config fail-fast behaved as designed both times; no secret was printed.

History — S4 tests: tsc/build exit 0; live HTTP harness 16/16 PASS (CORS/Helmet/404/400/logging).

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Live HTTP harness (temp script outside the repo, deleted after; built server with `CLIENT_URL=http://localhost:3000`, `NODE_ENV=development` via process env) — **16/16 PASS**: health 200 + DB connected; Helmet `x-content-type-options: nosniff` + CSP present, no `x-powered-by`; allowed origin echoed with `access-control-allow-credentials: true`; evil origin → 403 `{success:false,message:"Origin not allowed by CORS"}`; preflight → 204 + echoed origin; unknown route → 404 JSON `Route not found: GET /api/nope` with the `?token=…` value **not** echoed; malformed JSON POST → 400 `Invalid JSON body`; webhook path falls through to 404 JSON (raw parser reserved, handler is S14); request log lines present (`GET /api/health 200 …`) with no query secret and no request body in logs; stderr empty.

History — S3 tests: tsc/build exit 0; live Atlas `database:"connected"` health 200; SIGINT graceful shutdown exit 0.

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- **Atlas connectivity verified:** built server on port 5054 → stdout `Connected to MongoDB` + listening line, no stderr; `GET /api/health` → **200** `{"success":true,...,"data":{"status":"ok","database":"connected",...}}`. (Connection string value never printed.)
- **Graceful shutdown verified:** spawned built server (port 5055) that emits `SIGINT` internally after startup (deterministic on Windows, where external kill signals bypass handlers) → log showed `Received SIGINT, shutting down gracefully...` then `Shutdown complete`, exit code **0**, stderr empty. Harness was a temp file outside the repo and was deleted after the run.
- DB-down health path (503/degraded) is implemented in `src/app.ts` by `readyState`; not exercised live (would require stopping Atlas access) — startup fails fast instead when the DB is unreachable at boot (`start()` awaits `connectDB()` before listening).

History — S2 tests: tsc/build exit 0; missing `MONGODB_URI` and invalid `PORT` exit 1 with named errors; present `.env` boots with health 200.

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Missing var → clear error: built server run from a directory without `.env` exits 1 with `Invalid environment configuration: - MONGODB_URI is required but not set` (no values printed).
- Invalid value → clear error: `PORT=abc` exits 1 with `- PORT must be an integer between 1 and 65535`.
- Present var → boots: from `pixelmart-server/` (owner's gitignored `.env` with `MONGODB_URI` loaded by dotenv), `PORT=5053 node dist/server.js` passes validation (incl. Mongo scheme check) and `GET /api/health` returns **200**; startup log only, no env values logged. Note: S2 does not connect to MongoDB yet — Atlas connectivity is verified at S3.
- `git check-ignore -v .env` → `.gitignore:8:.env*`; `git status --ignored` shows `.env` as `!!` (ignored, never staged).

History — S1 tests: tsc/build exit 0, built + tsx boot health 200 on ports 5051/5052.

- `npx tsc --noEmit` — exit 0 (TypeScript 5.9.3).
- `npm run build` — exit 0; emits `dist/app.js` + `dist/server.js` (`dist/` is gitignored).
- Boot test (built server): `PORT=5051 node dist/server.js` → `GET /api/health` **200** `{"success":true,"message":"PixelMart server is healthy","data":{"status":"ok",...}}`; clean startup log, no stderr. Test process stopped; no test log files left behind.
- Boot test (dev path): `tsx src/server.ts` on port 5052 → `GET /api/health` **200**. (npm 12 in this environment blocks esbuild's postinstall script with a warning, but tsx ran correctly; if a future install breaks tsx, run `npm install-scripts approve esbuild`.)
- `git check-ignore -v .env .env.local` — both matched by `.env*` (`.gitignore:8`); `.env.example` remains trackable via `!.env.example`.

History — C1 tests: client `npm run typecheck` + `npm run lint` exit 0; no server code existed to test.

## Env needs

- S5 needed no new env vars (reuses server `.env` `MONGODB_URI` via the S3 connection; value never printed). 
- Known integration risk to verify at C5/S6: the User mirror declares `_id` as `ObjectId`. If Better Auth's Mongo adapter stores non-ObjectId string ids, S6/S7 queries must adapt (cast/compare accordingly) — check the actual `user` collection docs at C5 before relying on ref joins to User.
- S4 note carried forward: `CLIENT_URL` consumption is fail-closed when unset (localhost/no-Origin still work); set it to the deployed client domain before production (also planned JWT issuer base at S6).
- Upcoming gates: S6 needs C5 JWT live (`BETTER_AUTH_URL` = client origin; `CLIENT_URL` for CORS at S4), S7 `IMGBB_API_KEY`, S10 `BLOB_READ_WRITE_TOKEN`, S14 Stripe keys, S17 `GEMINI_API_KEY`. Client-side copy of `MONGODB_URI` in client `.env.local` is still needed at C5.

## Known issues

- Discrepancy vs master plan §1 (historical): the plan audited this repo as not-a-git-repo with no code; the placeholder `9cc9d71 first commit` predated the plan steps and did not count as S1. S1 is now genuinely implemented (above).
- Express 5 is installed (latest). S4 middleware/error-handling must be written against Express 5 APIs, not Express 4 assumptions.
- Root `PixelMart/` workspace md files are 2-line pointers to the in-repo canonical docs (root is never a git repo).

## Handoff

- Exact commit message for this step: `feat(server): add marketplace models and indexes`
- `Git committed: YES` — owner instruction ("commit it and go further") overrides the plan's default never-commit handoff; hash is in `git log`. The real `.env` was never staged (gitignored); index creation ran against the owner's Atlas DB (empty collections, intended S5 outcome).
- Next step: S6 only, then STOP.
