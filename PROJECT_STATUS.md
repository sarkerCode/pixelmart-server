# PixelMart Server — PROJECT_STATUS

Last updated: 2026-12-22 (C30 session sync). Canonical plan: `C:\Users\RuKu\.opencode\plan\pixelmart-master-plan.md`. Read this file + `pixelmart-client/PROJECT_STATUS.md` at every session start.

## Last completed

- **Transient auth-failure auto-retry (2026-12-25, ad-hoc; client-side, no server change)** — client commit `a5da3dd` (deployed prod via CLI + pushed). Owner saw 1s "Could not verify your session" / invalid-login flashes that worked on retry; client prod logs showed Atlas server-selection failures (`ReplicaSetNoPrimary`, connection closed, 30s timeout) closing the Mongo topology mid-request — server-side, not the user's connection. Client auth route now retries once on 5xx with a fresh Mongo client (`resetAuthHandler`), and profile/login verification auto-retries transient errors (600ms/1.5s/3s) while staying in loading state; definitive 4xx (403 blocked, wrong-password 401) never retry. This server's `verifyToken` path benefits from the same client retries (token refetched per attempt). See client `PROJECT_STATUS.md`.

- **One-click night mode toggle (2026-12-25, ad-hoc; client-side, no server change)** — client commit `2fa03eb` (deployed prod via CLI + pushed): the theme infrastructure already existed (next-themes + `.dark` tokens + hidden `d` hotkey); a visible `ThemeToggle` was added to the public header and dashboard topbar. Full step-by-step process + resume checklist for future sessions: `pixelmart-client/NIGHT_MODE.md`. Playwright-verified local + prod (flip + persistence). See client `PROJECT_STATUS.md`.

- **Admin profile edit section (2026-12-25, ad-hoc; client-side, no server change)** — client commit `2b7ca67` (committed locally, **not pushed**; deployed prod via CLI): new `/dashboard/admin/profile` reusing `ProfileSettings` against the existing `PATCH /api/users/me` (verifyToken-only, so admin was always allowed server-side — only the UI section was missing), plus a Profile sidebar item in the Admin console group. Playwright-verified local + prod (edit saves, persists, reverted). See client `PROJECT_STATUS.md`.

- **Admin restore archived product (2026-12-25, ad-hoc)** — commit `200d1f2` `feat(server): restore archived products to approved` + client companion `518b67e` (committed locally, **not pushed**; both deployed prod via CLI, server first). New `PATCH /api/products/admin/:id/restore` (verifyAdmin): archived → approved, clears `rejectionReason`, 409 when not archived; README endpoint list updated. Client archived rows show Restore instead of only Delete. Verified: `tsc --noEmit` + `build` + 14/14 tests; local + prod flow on "Silhouette Icon Set" (restore 200 → public 200 → re-restore 409 → re-archive 200 → public 404, left archived). See client `PROJECT_STATUS.md`.

- **Google sign-up on register page (2026-12-25, ad-hoc; client-side, no server change)** — client commit `0b189bb` (owner instructed), deployed live via CLI: register page mirrors login with "Continue with Google" + divider (existing server OAuth config in client `lib/auth.ts`); first-time Google users are account-created server-side by Better Auth and land on `/login` signed in. Prod verified (button visible, OAuth flow starts). See client `PROJECT_STATUS.md`.

- **Dashboard sidebar soft-navigation fix (2026-12-25, ad-hoc; client-side, no server change)** — client commit `22e03ef` (owner instructed). Every dashboard sidebar click flashed the full shell skeleton because the client's `AuthProfileProvider` keyed its profile cache by pathname and reset to `pending` on navigation. Profile now cached per user with background recheck; shell/sidebar stay mounted during soft navigation (all roles share the one provider in `app/dashboard/layout.tsx`). Client deployed live via CLI, typecheck+lint pass, Playwright-verified locally + on production. See client `PROJECT_STATUS.md`.

- **Production login fix — client Mongo topology closed (2026-12-25, ad-hoc; client-side, no server change)** — client commit `4c6ce29` (owner instructed). Prod admin login failed "Could not verify your session": client runtime logs `MongoTopologyClosedError` on sign-in/get-session and `/api/auth/jwks` 500, so this server's JWKS fetch failed and `/api/users/me` 401'd. Client fix (`getAuthHandler()` rebuilds MongoClient+auth when `hasBeenClosed`) verified typecheck+lint, deployed live via CLI; prod JWKS 200 (kid unchanged) and sign-in→token→`/api/users/me` 200 as admin/active. See client `PROJECT_STATUS.md`.

- **Database renamed `test` → `pixelmartdb` (2026-12-24)** — commits server `12598ed` `fix(server): use pixelmartdb database`, client `c5b38ee` `fix(client): use pixelmartdb for better auth store` (pushed + deployed prod via CLI). Both apps now force dbName `pixelmartdb` in code (client `lib/auth.ts` `client.db("pixelmartdb")`; server `mongoose.connect(uri, { dbName: "pixelmartdb" })`) — URIs unchanged (no db segment). All 13 collections + indexes copied from `test` via `$out` before the switch; JWKS keys copied so existing sessions/tokens stay valid. Old `test` database kept intact as rollback; drop it only after a soak period. Verified: local health/categories/JWKS + live prod health/categories (6) / JWKS kid unchanged.

- **Requirements-fix batch (2026-12-24, ad-hoc, from REQUIREMENTS_WORKFLOW.md)** — server commits `660c088` (docs: node:crypto JWT + CLIENT_URL issuer precedence), `3de77bc` (products pagination `totalCount` alias), `a773d35` (indexes: product status+fileType/avgRating, payment status+createdAt, order paymentStatus+createdAt and multikey items.sellerId), `97ae4c1` (buyer stats `recentDownloads`), `0cd90eb` (admin stats `monthlySales` orders/units series), `7e27313` (admin products seller summary), `339ae13` (admin payments buyer summary). Client companion steps RC1–RC17 are in `pixelmart-client/REQUIREMENTS_WORKFLOW.md` (same hashes recorded there). Verified per step (tsc/build/14 tests; client typecheck/lint passes). **Committed locally; NOT pushed, NOT deployed** — owner to push + CLI deploy both projects.

- **Production auth/session fix (2026-12-23, ad-hoc)** — commit `fix(server): verify better auth jwts with node crypto and reconnect stale db` (owner instructed the commit): every authenticated production request returned 401 `Invalid or expired token` (login page stuck on "Checking your session..."). Diagnosed from runtime logs with a real Better Auth JWT: (1) `resolveIssuer()` preferred `BETTER_AUTH_URL` (a leftover localhost value on the Vercel server project) over the CORS-proven `CLIENT_URL`; (2) jose v6 is ESM-only and @vercel/node bundles to CJS, rewriting the lazy `import("jose")` to `require` → `ERR_REQUIRE_ESM` on every verification (logged as `JWT verification failed [ERR_REQUIRE_ESM]`). Fixes in `src/middleware/auth.ts`: issuer = `CLIENT_URL ?? BETTER_AUTH_URL`; JWT verification reimplemented with `node:crypto` (`crypto.verify` for EdDSA/ES256, 5-minute cached JWKS fetch, issuer/exp checks) and jose removed from dependencies. `src/database/index.ts`: `connectDB()` now drops a cached connection whose `readyState` is no longer connected (fixed intermittent `/api/health` 503 `database: disconnected` on warm instances). Verified: `tsc --noEmit` + `build` + 14/14 Vitest; local token 200; **live production `/api/users/me` 200 with a real JWT** after CLI deploy. Env note for owner: `BETTER_AUTH_URL` on the server Vercel project should still be corrected to the client origin (now only a fallback).

- **B12 (client, for cross-repo state)** — `refactor(client): extract shared product upload hooks` (committed+pushed, not deployed per batching rule; local smoke 19/19). No server change. See client `PROJECT_STATUS.md`.
- **B9 (client, for cross-repo state)** — `feat(client): label seller earnings as estimates pending payout setup` (deployed live; monthly history net aligned to gross−commission). No server change. See client `PROJECT_STATUS.md`.
- **B8+B11 (for cross-repo state)** — B8 documentation choice: `docs(server): document payment scope limitations` (no refund/cancel endpoints, earnings are estimates) + production live URL filled in README (guide D5 closed). B11 client SEO (sitemap/robots/OG image) deployed live — sitemap 20 URLs on prod domain. See client `PROJECT_STATUS.md`. No server code change.
- **B7** — `ci(server): add github actions pipeline` + client `ci(client): add github actions pipeline and security headers` (committed+pushed+client deployed 2026-12-23): Actions on push/PR both repos (server: typecheck→typecheck:api→build→test; client: typecheck→lint→build with dummy build-only env) — **both first runs green on GitHub** (server `eff4ddc`, client `61fcbb5`). Client security headers live (`nosniff`, strict-origin referrer, SAMEORIGIN frame; CSP deferred). Unused `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` removed from client `.env.example`/README + both `ENV_SETUP.md` copies.
- **B6** — `test(server): add unit tests for pricing and dto safety` (committed+pushed+deployed 2026-12-23): Vitest (`vitest.config.mts`, `npm test`, no DB/network/env needed) with **14 tests** — order pricing (discount rules, integer-cent totals), earnings split (10% commission rounded, net = gross − commission invariant), public DTO key-leak scan (`storageKey`/`rejectionReason` absent recursively). Extractions (behavior-preserving except noted): `src/modules/order/orderPricing.ts` (`effectivePriceCents`+`computeOrderTotals`, used by createOrder), `src/modules/stats/earnings.ts` (`splitEarnings`, used at seller-stats + seller-sales rows/totals — note seller-stats/sales-totals net is now gross−commission instead of independently rounded 90%, ≤1¢ difference on odd cents), sync `toPublicProductResponse` mapper in `publicProduct.controller.ts`. `tsconfig.json` excludes `**/*.test.ts` from build emit. Tests: `npm test` 14/14 twice; `tsc --noEmit`+`build`+`typecheck:api` pass.
- **B5 (client, for cross-repo state)** — `test(client): add playwright route smoke coverage` (19/19 guest smoke tests, run twice). See client `PROJECT_STATUS.md`. No server change.
- **B4 (client, for cross-repo state)** — `feat(client): add admin categories management page` on S8 endpoints (no server change), committed+pushed and deployed live 2026-12-23; `/dashboard/admin/categories` 200. See client `PROJECT_STATUS.md`.
- **Deployment fixes (2026-12-23, committed `e3aa16d` + pushed same day)** — `fix(server): fix vercel functions deployment and jose esm loading`: production live at `https://pixelmart-server-pro.vercel.app` (Vercel team `ruku1`, Node 24.x) via CLI deploy from this folder. Three fixes: (1) `vercel.json` — explicit `"buildCommand": "npm run build"`, `"outputDirectory": "dist"`, `"installCommand": "npm install"` (auto-detect ran `tsc` then failed demanding `public/`); (2) `src/middleware/auth.ts` — lazy cached dynamic `import("jose")` instead of static import (jose v6 is ESM-only; static CJS require crashed Vercel with `ERR_REQUIRE_ESM`); (3) project settings (not in git): Node 26.x→24.x, dashboard build/output commands emptied. Deployed source was local code because both Vercel projects' Git links point at vercel.com/new **template repos** (`sarkerCode/pixelmart-server-pro`/`-client-pro`), not these real repos — owner reconnect pending (betterment guide D6). Verified: `tsc --noEmit`+`build`+`typecheck:api` pass, built `dist` auth exercise returns 401 for bogus Bearer, `vercel build --prod` succeeds, live `/api/health` 200 + categories/products/home data, CORS exact-origin (evil origin 403), no-token/bogus-token 401s. Also added do-not-harm section to `AGENTS.md` + `.vercelignore`; suggested docs commit: `docs(server): add production safeguards and deployment status` (`AGENTS.md`, `PROJECT_STATUS.md`, `.vercelignore`).
- **B3 (client, for cross-repo state)** — bare `/dashboard` 404 fixed (`app/dashboard/page.tsx`), deployed live via CLI, `/dashboard` 200. See client `PROJECT_STATUS.md`.
- **C30** (client) — `docs(client): finalize readme and production readiness` (project README, SEO metadata, a11y heading fix, env audit clean, Vercel checklist, 65/65 route load/reload smoke). **The full master plan (C1–C30, S1–S20) is complete.** See client `PROJECT_STATUS.md`.
- **S20** — `docs(server): add vercel production entrypoint and readme` (`api/index.ts` serverless handler (cached DB connect → Express), `vercel.json` rewrites + 60s duration, `typecheck:api` script, full README with env table/deployment; entrypoint smoke 4/4). **All server checkpoints S1–S20 are done.**
- **S19** — `feat(server): harden validation security and production cors` (rate limits on AI/uploads with Vercel trust-proxy, explicit 1MB JSON cap + 413 mapping, production CORS audit with boot warning, full route RBAC/ownership audit; 8/8 + 5/5 live checks). Owner Stripe/Vercel notes: the two Stripe secrets also go on the **server** Vercel project only, with the webhook secret from the Dashboard endpoint at `https://<server-domain>/api/payments/webhook`.
- **C29** (client) — `feat(client): add admin payments and review moderation`; server companion `GET /api/payments/admin` (safe ledger DTO; live check 16/16). See client `PROJECT_STATUS.md`.
- **C28** (client) — `feat(client): add admin products and orders management`; server companion admin order list/detail (`GET /api/orders/admin(/:id)`, buyer summaries, read-only by design — live check 16/16). See client `PROJECT_STATUS.md`.
- **C27** (client) — `feat(client): add admin users and seller applications` (users manage dialog + applications review queue on S7/S9 endpoints; typecheck/lint/build pass). See client `PROJECT_STATUS.md`.
- **C26** (client) — `feat(client): add admin dashboard overview` (`/dashboard/admin` from S16 with charts + category distribution; admin navy sidebar; typecheck/lint/build pass). See client `PROJECT_STATUS.md`.
- **C25** (client) — `feat(client): add seller reviews and profile pages`; server companion `GET /api/reviews/seller` (seller-scoped read-only reviews with product/rating filters; live check 14 pass + 1 explained artifact). See client `PROJECT_STATUS.md`.
- **C24** (client) — `feat(client): add seller sales and earnings pages`; server companion `GET /api/stats/seller/sales` (seller-scoped paid order lines with gross/10%/90% per row + totals, paginated; live check 12/12 incl. the endpoint). See client `PROJECT_STATUS.md`.
- **C23** (client) — `feat(client): implement seller product management` (status-filtered table, rejection banner, archive confirm, edit form with edit→pending notice + optional Blob replacement; live sequence 10/10). See client `PROJECT_STATUS.md`.
- **C22** (client) — `feat(client): implement seller add product form` (full form: S8 categories, ImgBB-proxy previews, direct private-Blob file upload via S10 passthrough with progress + no-reupload retry, → pending; the form's exact network sequence live-verified 7/7). See client `PROJECT_STATUS.md`.
- **C21** (client) — `feat(client): add seller overview with charts` (`/dashboard/seller` from S16 with Recharts monthly series; build milestone passed). See client `PROJECT_STATUS.md`.
- **C20** (client) — `feat(client): add buyer reviews and profile pages` (own-reviews CRUD page + profile with ImgBB-proxy photo, locked account fields; typecheck/lint/build pass). See client `PROJECT_STATUS.md`.
- **C19** (client) — `feat(client): add buyer purchases and downloads` (purchases table + transaction detail dialog + per-item S15 downloads; authed object-URL helper in `lib/api.ts`); server companion `feat(server): include paid transaction id in order responses` (`da70628`: latest paid `transactionId` on the S13 DTO, null when unpaid; live-verified). See client `PROJECT_STATUS.md`.
- **C18** (client) — `feat(client): add buyer dashboard overview` (`/dashboard/buyer` stat cards + recent purchases from S16; typecheck/lint/build pass). See client `PROJECT_STATUS.md`.
- **S18** — `chore(server): add seed script and index verification` (`src/seed.ts`, `npm run seed`: production-guarded, idempotent demo catalog — 6 categories, 2 sellers, 8 approved products with best-effort placeholder Blobs, 6 reviews, rating recompute, 18 indexes ensured; run twice + guard + API verification all pass). Seed data intentionally remains in the dev DB.
- **S16** — `feat(server): add aggregation dashboard statistics` (`src/modules/stats`: scoped buyer/seller/admin `$aggregate` endpoints — seller 10%/90% split, zero-filled 6-month series, weighted avg rating, best sellers; 21/21 live checks with exact figures + baseline-delta admin assertions).
- **C17** (client) — `feat(client): add become seller and public seller profile` (guarded `/become-seller` with pending/approved/rejected states + re-apply; server-rendered `/sellers/[id]` resolving the C13 links; typecheck/lint/build pass, live smoke 8 pass + 2 explained artifacts). See client `PROJECT_STATUS.md`.
- **C16** (client) — `feat(client): implement product review interface` (verified reviews section on product details: paginated list, eligible-buyer create/edit/delete own with confirm dialog, seller/guest/non-buyer states; typecheck/lint/build pass). See client `PROJECT_STATUS.md`.
- **S15** — `feat(server): add secure downloads and reviews api` (`src/modules/download` + `src/modules/review`: paid-order-gated private Blob streaming download, never exposing token/URL; paid-only one-per-buyer reviews with own CRUD, admin soft-remove+reason, rating recompute; model extended with removal fields; 36/36 live checks incl. real private Blob round-trip).
- **C15** (client) — `feat(client): add stripe flow and payment result pages` (checkout → S13 order → S14 session redirect with same-order retry; success/cancelled pages poll server-verified order status, redirect params never trusted; typecheck/lint/build pass, route smoke 6/6). See client `PROJECT_STATUS.md`.
- **S14** — `feat(server): integrate stripe checkout and webhook` (`src/modules/payment`: hosted Checkout Session from the server order snapshot, raw-body signature-verified webhook, transactional exactly-once paid transition + `totalSales` increments; 17/17 live checks incl. real test-mode session creation and signed-webhook replay). Owner provided `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` locally (names verified, values never printed).
- **C14** (client) — `feat(client): add cart and checkout pages` (`lib/cart.tsx` localStorage store, `/cart`, protected `/checkout` posting to S13 with server-confirmed totals + inline revalidation errors; typecheck/lint/build pass, cart store 8/8 + route smoke 8/8). See client `PROJECT_STATUS.md`.
- **S13** — `feat(server): add orders api with server price validation` (`src/modules/order`: buyer create with DB-recomputed prices/discounts, forged-price stripping, unapproved/own-product rejection, item snapshots; own-only paginated list/detail; 22/22 live checks pass).
- **C13** (client) — `feat(client): build product details page` (`cfc08d6` in `pixelmart-client`: server-fetched approved-only detail, gallery, seller link, rating summary, guest-aware buy actions, real 404; browser-verified). See client `PROJECT_STATUS.md`.
- **C12** (client) — `feat(client): implement explore search filter sort pagination` (`c25b197` in `pixelmart-client`: URL-synced debounced search, category/price/rating/fileType filters, sort, pagination, clear/empty/error states; browser-verified incl. reload; build milestone passed).
- **C11** (client) — `feat(client): complete home sections and ai recommendations` (`6cb5930` in `pixelmart-client`: creators + latest-4 reviews from `/api/home`, AI widget live-verified against S17, Why PixelMart, How It Works, seller CTA).
- **S17** — `feat(server): add gemini ai recommendation endpoint` (`e644724`: `POST /api/ai/recommend` approved-catalog prompt → Gemini → DB id re-validation → public DTOs; timeout/upstream/missing-key graceful empty fallback; default model `gemini-flash-lite-latest` after live 404s on retired 2.5 models). Rechecked before commit (no defects; tsc/build pass).
- **C10** (client) — `feat(client): add product card and home discovery sections` (`775d645` in `pixelmart-client`: `ProductCard` + Featured/Trending/Recently Added from `/api/home`, skeleton/empty/error states; browser-verified card fields with no `storageKey` exposure). See client `PROJECT_STATUS.md`.
- **C9** (client) — `feat(client): build hero with marketplace search` (`819dbbc` in `pixelmart-client`: hero headline/search → `/explore?search=…`, asset-type collage, Framer Motion collage with reduced-motion handling; browser-verified submit routing).
- **S12** — `feat(server): add product discovery and home feeds api` (`d18f8c2`: approved-only public list `$text` search + category/seller/price/rating/fileType filters + sorts + pagination shape, approved-only detail, `/api/home` featured/trending/recent/creators/latestReviews; 25/25 live checks pass).
- **S11** — `feat(server): add admin product moderation api` (`27700dc`: admin list all statuses + filters/pagination, approve, reject-with-stored-reason, archive, hard delete with Blob cleanup; 28/28 live checks pass).
- **S10** — `feat(server): add seller product crud with private blob storage` (`27e0621`: seller create forced-pending with active-category + storageKey-prefix checks, own list/detail, update→pending, soft-archive delete; Blob token endpoint with path confinement + ≤100MB, live private upload verified).
- **S9** — `feat(server): add seller application workflow` (`af9ea39`: buyer submit with duplicate-pending 409, own-status endpoint, admin list/detail, transactional approve flipping role to seller, reject-with-reason; 27/27 live checks pass).
- **C8** (client) — `feat(client): add reload-safe role route guards` (`75145f1` + recheck fix `091a930` in `pixelmart-client`: auth-profile provider + per-role segment guards, blocked screen, wrong-role → `/unauthorized`, session-wired shells; browser-verified direct-nav + refresh per role). See client `PROJECT_STATUS.md`.
- **S8** — `feat(server): add category management api` (`2cbc515`: public active-only list, admin create/rename/activate/deactivate with duplicate-name 409s, `assertCategoryActive` gate for S10; 23/23 live checks pass).
- **C7** (client) — `feat(client): implement login google auth and redirects` (`f63324b` in `pixelmart-client`: email/password + Google login, DB-role redirects, sanitized `returnTo`, blocked handling; Google keys provided by owner and initiation live-verified). See client `PROJECT_STATUS.md`.
- **C6** (client) — `feat(client): implement registration with imgbb upload` (`4ca8335` in `pixelmart-client`: `/register` with zod rules, client photo compression, sign-up → ImgBB proxy → profile patch flow; also aligned server `minPasswordLength: 6`. Live sequence 14/14 pass).
- **S7** — `feat(server): add user profile admin users and imgbb proxy` (`ec67f8e`: `GET/PATCH /api/users/me` whitelist, public seller profile, admin list/role/status with last-active-admin guard, ImgBB proxy with magic-byte validation + 4MB limit; 29/29 live checks pass).
- **S6** — `feat(server): add jwt verification and rbac middleware` (`59fc1f3`: JWKS `verifyToken` + DB-current role/status, buyer/seller/admin guards, ownership helpers, README/ARCHITECTURE auth docs; verified with a real C5 JWT).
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

- Owner actions: (1) reconnect Vercel Git to `sarkerCode/pixelmart-server` / `pixelmart-client` (guide D6; projects still linked to template repos, pushes do not auto-deploy yet — CLI deploys work meanwhile); (2) production Google OAuth callback + Stripe webhook endpoint `https://pixelmart-server-pro.vercel.app/api/payments/webhook` (update `STRIPE_WEBHOOK_SECRET` on this project + CLI redeploy); (3) correct `BETTER_AUTH_URL` on this Vercel project to the client origin (`https://pixelmart-client-pro.vercel.app`) — after the 2026-12-23 auth fix it is only a fallback (`CLIENT_URL` wins), but a leftover localhost value stays misleading. Next agent step: none — requirements audit (2026-12-23) closed B10/B13/B14 as out-of-scope (see client status/guide §0A citations); client B12 refactor awaits a batched deploy when the owner wants it live.

## Step checklist

- [x] S1 — init Express+TS backend + health + `.gitignore`
- [x] S2 — typed env config + validation, `.env.example` (owner `MONGODB_URI` provided locally)
- [x] S3 — Mongoose `globalThis`-cached connect, health reflects DB
- [x] S4 — CORS allowlist, security headers, logging, central error/404 JSON
- [x] S5 — models + indexes
- [x] S6 — JWT (JWKS/`jose`) + RBAC middleware (depends C5 live)
- [x] S7 — users/admin + ImgBB proxy (owner `IMGBB_API_KEY` provided locally)
- [x] S8 — categories API
- [x] S9 — seller application workflow
- [x] S10 — seller products + Blob token endpoint (owner Blob store/token provided locally)
- [x] S11 — admin product moderation
- [x] S12 — public discovery + home feeds
- [x] S13 — orders with server price validation
- [x] S14 — Stripe checkout + webhook (owner Stripe keys provided locally)
- [x] S15 — secure downloads + reviews
- [x] S16 — aggregation dashboard statistics
- [x] S17 — Gemini AI recommendations (owner `GEMINI_API_KEY` provided locally; before C11)
- [x] S18 — dev-guarded seed + index verification
- [x] S19 — hardening (zod, RBAC/ownership audit, rate limits, prod CORS)
- [x] S20 — Vercel entrypoint (`api/index.ts`, `vercel.json`) + README

Full scope + commit messages: `DEVELOPMENT_ROADMAP.md`.

## Files changed at S20

- `api/index.ts` (new) — Vercel serverless handler: `connectDB()` (globalThis-cached, S3) before delegating to the Express app; DB failure → 503 JSON without driver details. `app(req, res)` keeps all routing identical to local.
- `vercel.json` (new) — rewrite `/(.*)` → `/api/index`; `api/index.ts` `maxDuration: 60` (AI has its own 15s timeout; large Blob downloads stream).
- `tsconfig.api.json` + `typecheck:api` script — type-checks `src` + `api` together without emitting (the main `tsc` build still emits only `src` → `dist`).
- `README.md` — production README: overview/live-URL placeholder/stack, local scripts, env-name table, Vercel deployment (entrypoint, rewrites, Stripe webhook endpoint/mode), plus the existing auth-flow, hardening, and route documentation.
- `AGENTS.md` sequencing (S20 done, C30 next). No new dependencies, no new env vars.

History — files changed at S19:

- `src/middleware/rateLimit.ts` (new) — `aiRateLimiter` (30/15min) and `uploadRateLimiter` (40/15min) with draft-8 headers and JSON 429 messages; wired on `POST /api/ai/recommend` and both `POST /api/uploads/*` routes.
- `src/app.ts` — production-only `trust proxy 1` (real client IP behind Vercel; required by the limiter), boot warning when production has no `CLIENT_URL` (fail-closed CORS would block all browsers), and an explicit `express.json({ limit: "1mb" })` cap.
- `src/middleware/errorHandler.ts` — maps body-parser `entity.too.large` to **413** `Request body is too large` (was falling through to 500).
- `package.json`/`package-lock.json` — added `express-rate-limit`. `README.md` hardening section. `AGENTS.md` sequencing (S19 done, S20 next).
- Audit result (no code change needed): all 81 route registrations reviewed — every mutating route is `verifyToken` + role-guarded (admin/seller/buyer), public routes are read-only GETs, ownership checks live in the controllers (orders, products, reviews, downloads, seller applications), and all bodies/queries are zod-parsed or id-validated; payment/product/order DTOs expose no secrets (the C29 safe-key assertion is part of the live check).

History — files changed at C29 (client + server companion):

- Server: `payment.controller.ts` `listAdminPayments` (safe DTO + minimal order summary) mounted at `GET /api/payments/admin` behind `verifyAdmin`; `README.md` updated.
- Client: `admin-payments.tsx` + `admin-reviews.tsx` pages, `AdminPayment(sPage)` types. See client `PROJECT_STATUS.md`.

History — files changed at C28 (client + server companion):

- Server: `order.controller.ts` `listAdminOrders`/`getAdminOrder` (search id/email/name, payment-vs-order status filter, buyer summaries, paid transaction ids), mounted at `GET /api/orders/admin(/:id)` before the buyer `/:id` route in `order.routes.ts`; `README.md` updated.
- Client: `admin-products.tsx` (moderation actions), `admin-orders.tsx` (read-only monitor), both admin pages, `AdminProductsPage`/`AdminOrder(s)` types. See client `PROJECT_STATUS.md`.

History — files changed at C27 (client):

- `admin-users.tsx` (table + manage dialog) + `admin-seller-applications.tsx` (queue + approve/reject dialog); admin pages; related list types. No server code changed at C27. See client `PROJECT_STATUS.md`.

History — files changed at C26 (client):

- `admin-overview.tsx` + `/dashboard/admin` page (S16 stats: cards, revenue/registrations charts, category distribution); `dashboard-shell.tsx` admin navy sidebar; `AdminStats` type. No server code changed at C26. See client `PROJECT_STATUS.md`.

History — files changed at C25 (client + server companion):

- Server: `review.controller.ts` `listSellerReviews` (own-products scoping, product/rating filters, removed excluded) mounted at `GET /api/reviews/seller` in `review.routes.ts`; `README.md` updated.
- Client: `seller-reviews.tsx` page, `profile-settings.tsx` (generalized from `buyer-profile.tsx`, seller storefront card), seller profile route, buyer profile page import updated. See client `PROJECT_STATUS.md`.

History — files changed at C24 (client + server companion):

- Server: `stats.controller.ts` `getSellerSales` (own paid lines via aggregate, product `$lookup`, integer-cent gross/commission/net, scoped totals + pagination) mounted at `GET /api/stats/seller/sales` in `stats.routes.ts`; `README.md` updated.
- Client: `seller-sales.tsx` + `seller-earnings.tsx` pages, `SellerSale` types. See client `PROJECT_STATUS.md`.

History — files changed at C23 (client):

- `seller-products.tsx` (table/filter/banner/archive) + `seller-product-edit.tsx` (prefilled edit form, image management, optional Blob replacement, edit→pending notice); `SellerProduct` types. No server code changed at C23. See client `PROJECT_STATUS.md`.

History — files changed at C22 (client):

- `seller-add-product.tsx` (`/dashboard/seller/products/add`) — fields/category/previews/Blob-direct file upload with progress and retained-pathname retry; `lib/api.ts` `getBearerToken()`; `@vercel/blob` client dep. No server code changed at C22. See client `PROJECT_STATUS.md`.

History — files changed at C21 (client):

- `seller-overview.tsx` + `/dashboard/seller` page — S16 seller stats with Recharts composed chart (units bars + gross line), best sellers, status counts.
- `lib/types.ts` — `SellerStats`. No server code changed at C21. See client `PROJECT_STATUS.md`.

History — files changed at C20 (client):

- `buyer-reviews.tsx` (own reviews CRUD, removed flagged) + `buyer-profile.tsx` (S7 whitelist PATCH + ImgBB proxy photo, locked email/role/status); `StarInput`/`StarsRow` exported from `product-reviews.tsx` for reuse. No server code changed at C20. See client `PROJECT_STATUS.md`.

History — files changed at C19 (client + server DTO):

- Server: `order.controller.ts` — `toOrderResponses` adds latest paid `transactionId` (batched; null when unpaid), committed as `da70628`.
- Client: `buyer-purchases.tsx` (table/detail dialog/downloads), `lib/api.ts` `downloadAuthenticatedFile`, `lib/types.ts` `Order.transactionId`. See client `PROJECT_STATUS.md`.

History — files changed at C18 (client):

- `components/dashboard/buyer-overview.tsx` + `app/dashboard/buyer/page.tsx` — stat cards + recent purchases from S16 `GET /api/stats/buyer` inside the C8 buyer guard.
- `lib/types.ts` — `BuyerStats`. No server code changed at C18. See client `PROJECT_STATUS.md`.

History — files changed at S18:

- `src/seed.ts` + `npm run seed` script — production-guarded (`NODE_ENV=production` refuses unless `--force`, verified exit 1 before any writes), idempotent by natural keys (category name, user email, product name+seller, buyer+product review): 6 categories, 2 sellers + 3 buyers (display-only, no passwords), 8 approved products across categories/sellers with best-effort tiny placeholder Blob uploads, 6 reviews with `avgRating`/`ratingCount` recomputed; runs `createIndexes()` on Category/Product/Order/Payment/Review/SellerApplication (18 indexes ensured; `user` skipped — Better Auth owns it).
- `README.md` seed note, `AGENTS.md` sequencing (S18 done, C18 next). No new dependencies (reuses `@vercel/blob`), no new env vars.
- **Data note:** the seed was run against the owner's dev DB and intentionally left in place (demo catalog for C18+ dashboards); re-runs are no-ops. The 8 placeholder blobs live under `products/seed/` in the owner's Blob store.

History — files changed at S16:

- `src/modules/stats/stats.controller.ts` + routes (mounted `/api/stats`, role-guarded): buyer (paid purchases/spent, distinct downloadable products, live review count, 5 recent paid orders via the now-exported S13 `toOrderResponses`), seller (products by status, units/gross from paid items, integer-cent 10% commission / 90% net, rating-count-weighted avgRating, zero-filled last-6-months sales+gross series bucketed by `paidAt`, top-5 best sellers with product lookup), admin (users by role, product totals/by-status, orders, webhook-verified revenue from paid Payments, zero-filled monthly revenue + registrations, category distribution incl. zero-product categories via `$lookup`).
- `src/modules/order/order.controller.ts` — `toOrderResponses` exported for stats reuse (no behavior change).
- `README.md` stats contract, `AGENTS.md` sequencing (S16 done, S18 next). No new dependencies, no new env vars.

History — files changed at C17 (client):

- `components/seller/become-seller.tsx` (`/become-seller`, AuthProfile-guarded): pending/approved/rejected status cards, re-apply prefill, S9 submit with inline errors.
- `app/(public)/sellers/[id]/page.tsx` — server-rendered public seller profile + approved grid (S7 + S12 sellerId filter).
- `lib/types.ts` — `PublicSellerProfile`, `SellerApplication`. No server code changed at C17. See client `PROJECT_STATUS.md`.

History — files changed at C16 (client):

- `components/reviews/product-reviews.tsx` — verified list + eligible-buyer create/edit/delete-own (confirm dialog) on `/products/[id]`; seller/guest/non-buyer/removed states; server errors inline + toasts.
- `app/(public)/products/[id]/page.tsx` — "Verified reviews" card wired in; `lib/types.ts` review DTOs. No server code changed at C16. See client `PROJECT_STATUS.md`.

History — files changed at S15:

- `src/modules/download/download.controller.ts` + routes (mounted `/api/downloads`): buyer + paid order containing the product (else 403; unknown product 404), then **streams the private Blob server-side** via `@vercel/blob` `get(storageKey, {access: "private", token})` with `Content-Disposition: attachment` + length; token/URL never reach the client; missing blob → 404, upstream read failure → 502, missing token config → 500.
- `src/modules/review/review.controller.ts` + routes (mounted `/api/reviews`): `POST /` paid-only create (own-product 403, duplicate 409 incl. unique-index catch), `GET /product/:id` public paginated list, `GET /me` own (removed flagged), `PATCH`/`DELETE /:id` own-only (removed reviews locked at 409), admin `GET /` (productId/rating/search filters) + `PATCH /:id/remove` `{reason}` soft-remove. Every mutation recomputes `avgRating`/`ratingCount` from live reviews.
- `src/modules/review/review.model.ts` — added soft-remove fields `removedAt`/`removedBy`/`removalReason` (removed reviews excluded from public lists + ratings; the unique buyer+product index still blocks replacements).
- `src/app.ts` mounts, `README.md` contracts, `AGENTS.md` sequencing (S15 done, C16 next). No new dependencies (reuses `@vercel/blob` from S10), no new env vars.

History — files changed at C15 (client):

- `components/cart/checkout-page.tsx` — order → clear cart → S14 session redirect; same-order retry-payment card if session creation fails after order creation.
- `components/cart/payment-result.tsx` + `app/(public)/checkout/{success,cancelled}/page.tsx` — server-verified result states via 3s polling of `GET /api/orders/:id` while pending; paid/confirming/cancelled/retry states; `session_id` deliberately ignored as proof.
- `lib/types.ts` — `CheckoutSession`. No server code changed at C15. See client `PROJECT_STATUS.md`.

History — files changed at S14:

- `src/modules/payment/payment.controller.ts` — `createCheckoutSession` (buyer, own order via `assertOwner`; paid order → 409; line items from the S13 snapshot prices with DB product names; `client_reference_id` + `metadata.orderId/buyerId`; success `/checkout/success?orderId=…&session_id={CHECKOUT_SESSION_ID}`, cancel `/checkout/cancelled?orderId=…` on the client origin from `CLIENT_URL`/`BETTER_AUTH_URL`; stores pending Payment keyed by session id; returns `{orderId, sessionId, url}`) and `handleStripeWebhook` (raw-body signature verify via `constructEvent` — 400 on bad/missing signature; handles `checkout.session.completed` + `async_payment_succeeded`, ignores other types with 200; **transaction**: status-guarded paid transition, Payment upsert paid+`validatedAt`, order paid/completed+`paidAt`, per-item `totalSales` `$inc` — replays ack `alreadyProcessed:true` without double-counting; unknown order ids ack 200 ignored). Missing keys → 500 `Payments are not configured` (never logged).
- `src/modules/payment/payment.routes.ts` — mounted at `/api/payments` in `src/app.ts`: `POST /checkout-session` (verifyToken+verifyBuyer), `POST /webhook` (relies on the S4 raw-body parser mounted at this exact path before the JSON parser).
- `package.json`/`package-lock.json` — added `stripe`. `README.md` — payments contract + env. `AGENTS.md` — sequencing (S14 done, C15 next).
- **Vercel note (answered to owner this session):** the two Stripe secrets must also be set on the **server Vercel project only** (Production), with the webhook signing secret taken from a Dashboard endpoint at `https://<server-domain>/api/payments/webhook` in the matching test/live mode; the client project does not take these keys.

History — files changed at C14 (client):

- `lib/cart.tsx` — guest-allowed localStorage cart store (context + external store, dedupe, 99-cap, hydration-safe), totals in integer cents.
- `components/cart/cart-page.tsx` (`/cart`) + `components/cart/checkout-page.tsx` (`/checkout`, protected via `AuthProfileProvider`: guest → `/login?returnTo=/checkout`, buyer-only; posts S13 order, server errors inline, cart preserved on failure, cleared on success).
- `components/product/buy-actions.tsx` rewired (guest Add to Cart; Buy Now → `/checkout`), `card-add-to-cart.tsx` + card footer button, header cart badge (`public-header.tsx`), `lib/types.ts` `CartItem`/`Order` DTOs, `providers.tsx` cart wiring. No server code changed at C14. See client `PROJECT_STATUS.md`.

History — files changed at S13:

- `src/modules/order/order.controller.ts` — buyer order create/list/detail with safe DTOs (items embed a `{id,name,image,fileType}` product summary; no `storageKey` anywhere). Create: zod `{items:[{productId, quantity?}]}` (1–50 items, quantity int 1–99) — **unknown fields such as client-sent prices are stripped**; duplicate productIds merge by summed quantity; prices recomputed in integer cents from the DB (effective price = valid `discountPrice` else `price`; `subtotal` at list price, `discount` = summed savings, `total` = effective amount); **missing product → 400, non-approved → 400, own product → 403**; items snapshotted with `sellerId` + effective unit price; statuses default `pending`/`pending`. List: own-only, newest first, paginated `{orders, pagination}`. Detail: invalid/unknown id → 404, another buyer's order → 403 (`assertOwner`).
- `src/modules/order/order.routes.ts` — mounted at `/api/orders` in `src/app.ts`; all routes `verifyToken`+`verifyBuyer`. Admin order views arrive at C28.
- `README.md` — orders routes + contract. `AGENTS.md` — sequencing (S13 done, C14 next).
- No new dependencies, no new env vars.

History — files changed at S17:

- `src/modules/ai/ai.controller.ts` — `POST /api/ai/recommend` (public): zod `{query}` (trim, 1–500 chars → 400s); loads ≤50 approved products (top by sales/rating) as a compact catalog; prompts Gemini via REST `generateContent` (API key in `x-goog-api-key` header — never in URL/logs; `AbortSignal.timeout(15s)`; JSON-mode, temp 0.2, ≤6 ids instructed); **re-validates every returned id against the DB** (ObjectId-valid, deduped in model order, approved-only re-query, max 6) so hallucinated ids can never reach clients; responds `{success,message,data:{recommended: PublicProduct[]}}` reusing the S12 DTO mapper. Missing key / empty catalog / timeout / upstream non-2xx / unparseable reply all degrade gracefully to HTTP 200 `{recommended:[]}` with a message (upstream failures logged by status/error name only).
- `src/modules/ai/ai.routes.ts` — mounted at `/api/ai` in `src/app.ts` (public; rate limiting is S19).
- `src/config/index.ts` — optional typed `geminiModel` (`GEMINI_MODEL` env, added to `.env.example` as an optional override line; default in code `gemini-flash-lite-latest`).
- `src/modules/product/publicProduct.controller.ts` — `toPublicProductResponses` now exported for reuse by the AI module (no behavior change).
- `README.md` — AI endpoint documented. `AGENTS.md` — sequencing (S17 done, C11 next).
- **Model finding:** the originally-planned default `gemini-2.5-flash` returns **404 for new API keys** live (error text itself redirects to the 3.5 generation); model-list + probe checks (names/statuses only) identified `gemini-flash-lite-latest` as working (200, correct JSON), so that is the default, overridable via `GEMINI_MODEL`.

History — files changed at S12:

- `src/modules/product/publicProduct.controller.ts` — public DTO mapper (**omits `storageKey`/`rejectionReason`**, embeds `{id,name,image}` seller summary), `listPublicProducts` (approved-only; `$text` search over S5 text index name/description/tags; `categoryId` (+`category` alias)/`sellerId` ObjectId-validated filters, min/max price, `rating` → `avgRating>=$`, `fileType` lowercased equality; sorts `price-asc|price-desc|recent|best-selling`; response `data:{data,total,page,pageSize,totalPages}`; invalid combos → 400), `getPublicProduct` (approved-only else 404), `getHomeFeeds` (featured top-rated 6 / trending top-sales 6 / recent 6, creators `$group`+`$lookup` seller aggregation with `?creatorsLimit=` default 6, latestReviews `$lookup` pipeline limited to approved products with buyer/product summaries).
- `src/modules/product/home.routes.ts` + mounts: `GET /api/products` + `GET /api/products/:id` added **after** `/me` and `/admin` literals in `product.routes.ts`; `GET /api/home` mounted in `src/app.ts`.
- `README.md` — discovery/home routes. `AGENTS.md` — sequencing (S12 done, C9 next).

History — files changed at S11:

- `src/modules/product/adminProduct.controller.ts` — `listAdminProducts` (all statuses; zod pagination + optional status/categoryId/search filters; invalid categoryId → 400; newest first), `getAdminProduct`, `approveProduct` (pending-only atomic conditional update → approved + reason unset; non-pending → 409), `rejectProduct` (reason required, stored in `rejectionReason`; pending-only 409), `archiveAdminProduct` (any status → archived, idempotent), `deleteAdminProduct` (hard delete + best-effort private-Blob `del(storageKey)` — failures logged by pathname only, never block moderation; returns the deleted snapshot DTO).
- `src/modules/product/product.controller.ts` — exported `toProductResponse` + shared `findProductOrThrow` for the admin controller.
- `src/modules/product/product.routes.ts` — admin routes under `/api/products/admin` (list/detail/approve/reject/archive/delete), all `verifyToken`+`verifyAdmin`, distinct from seller `DELETE /:id` soft-archive.
- `README.md` — moderation routes. `AGENTS.md` — sequencing (S11 done, S12 next).

History — files changed at S10:

- `src/modules/product/product.controller.ts` — seller CRUD with zod validation + DTO: create (**forced `pending`**, sellerId from token, server-owned fields stripped; active-category gate via S8 `assertCategoryActive`; `storageKey` confined to `products/<sellerId>/…`; discount<price enforced here per S5 deferral), own list (pagination + status filter), own detail, update (ownership 403 via `assertOwner`; **any content edit → back to `pending` + rejection reason cleared**; archived edits → 400; cross-field discount check against effective price), delete = **soft archive** (idempotent; hard delete is admin-only at S11, preserving order/download references).
- `src/modules/product/product.routes.ts` — mounted at `/api/products`, all `verifyToken`+`verifySeller`: POST `/`, GET `/me`, GET `/me/:id`, PATCH `/:id`, DELETE `/:id`. Public discovery routes join this router at S12 (below `/me`).
- `src/modules/upload/upload.controller.ts` — added `issueBlobToken` + `MAX_PRODUCT_FILE_BYTES` (100MB): seller-only endpoint issuing `@vercel/blob/client` v3 `handleUpload` tokens (server token from env, pathname confined to `products/<userId>/…`, `addRandomSuffix:false`, max-size bound, tokenPayload=userId). Supports both our direct `{pathname}` → envelope `{token}` contract (for `put`-style clients) and the SDK `upload()` passthrough (`type:"blob.generate-client-token"` + Authorization header → raw `{clientToken}` result the SDK expects). Missing store token → 500 `File upload is not configured`.
- `src/modules/upload/upload.routes.ts` — `POST /api/uploads/blob-token` (verifyToken+verifySeller).
- `package.json` / `package-lock.json` — added `@vercel/blob` ^3.0.0. `README.md`/`AGENTS.md` updated (routes + sequencing).

History — files changed at S9:

- `src/modules/sellerApplication/sellerApplication.controller.ts` — submit (buyer-only via route guard; zod storeName/storeDescription; **409 on duplicate pending**; re-apply after rejection allowed), own-status (`GET /me` → latest application or `data:null`), admin list (status filter + pagination, applicant summaries), admin detail (404-safe), **approve inside a Mongoose transaction** (`session.withTransaction`: re-reads application, requires pending else 409, flips status→approved + clears reason, sets user role=`seller` — both or neither, verified on Atlas), reject (reason required/stored, pending-only 409, atomic `findOneAndUpdate` on `{status:"pending"}`).
- `src/modules/sellerApplication/sellerApplication.routes.ts` — mounted at `/api/seller-applications`: POST `/` (verifyToken+verifyBuyer), GET `/me` (verifyToken), GET `/` + GET `/:id` + PATCH `/:id/approve|reject` (verifyToken+verifyAdmin).
- `src/app.ts` — router mount. `README.md` — routes list. `AGENTS.md` — sequencing (S9 done, S10 next).

History — files changed at S8:

- `src/modules/category/category.controller.ts` — handlers with zod validation + safe DTO (`id/name/isActive/createdAt/updatedAt`): public active-only list (alphabetical), admin all-list, create (201), rename (PATCH), activate/deactivate (PATCH `/:id/status` `{isActive:boolean}`). Duplicate names rejected case-insensitively pre-check **and** via unique-index catch → **409**; blank/too-long names and non-boolean status → 400; invalid/unknown ids → 404.
- `src/modules/category/category.routes.ts` — `GET /` public; `GET /all`, `POST /`, `PATCH /:id`, `PATCH /:id/status` behind `verifyToken`+`verifyAdmin`. Mounted at `/api/categories`.
- `src/modules/category/category.service.ts` — `findCategoryByIdOrThrow` + `assertCategoryActive` (404 unknown, 400 inactive) for S10 product create/update enforcement ("sellers cannot pick inactive").
- `README.md` — routes list updated (categories). `AGENTS.md` — sequencing updated (S8 done, C8 next).

History — files changed at S7:

- `src/modules/user/user.controller.ts` — DTO mapper (safe fields only, `_id`→`id` string) + handlers: `getMe`; `updateMe` (zod whitelist **name/phone/bio/image only** — role/status/email in the body are stripped and can never self-assign; empty-after-whitelist → 400; phone/bio/image `null`/"" clears to null); `getPublicSeller` (role=seller only else 404, hides email/phone, adds approved `productCount`); `listUsers` (admin; page/pageSize≤100/search-escaped-name-email-phone/optional role+status filters; `{users, pagination:{total,page,pageSize,totalPages}}`, newest first); `changeUserRole` / `changeUserStatus` (admin; zod enums; **last-active-admin guard** — the final active admin cannot be demoted or blocked, 400; other admins only). Invalid/nonexistent ids → 404 (no CastError leaks).
- `src/modules/user/user.routes.ts` — `GET/PATCH /me` (verifyToken), `GET /sellers/:id` (public), `GET /` + `PATCH /:id/role` + `PATCH /:id/status` (verifyToken+verifyAdmin). Mounted at `/api/users` in `src/app.ts`.
- `src/modules/upload/upload.controller.ts` — ImgBB proxy: `POST /api/uploads/imgbb` (verifyToken), multer memory single `image` field, 4MB hard limit (413), **magic-byte sniffing** (jpeg/png/gif/webp/bmp — declared mimetype never trusted), forwards to `api.imgbb.com/1/upload` with server-only `IMGBB_API_KEY` (missing key → 500 `Image upload is not configured`), returns only `{url, displayUrl, thumbUrl}` (no key, no delete capability); upstream/network failures → 502 with status-only server log.
- `src/modules/upload/upload.routes.ts` — route mount at `/api/uploads`.
- `package.json` / `package-lock.json` — added `zod` ^4.6.7, `multer` ^2.5.0 (runtime), `@types/multer` ^2.3.0 (dev).
- `AGENTS.md` — sequencing updated (S7 done, C6 next).

History — files changed at S6:

- `src/middleware/auth.ts` — `verifyToken` (JWKS via `jose` `createRemoteJWKSet` at `<issuer>/api/auth/jwks`, cached; issuer = `BETTER_AUTH_URL` origin falling back to `CLIENT_URL`; `jwtVerify` with `algorithms: ["EdDSA","ES256"]` — real C5 tokens inspected: EdDSA + kid, iss origin, string `sub`, `exp` present); then loads **current** role/status from the `user` mirror by `sub` (JWT role/status claims are issuance snapshots and are deliberately not trusted). Errors: 401 missing/malformed/invalid-or-expired/unknown user (CastError → 401), 403 blocked, 500 `Authentication is not configured` when no issuer is configured. `requireRole` factory + `verifyBuyer`/`verifySeller`/`verifyAdmin` (exact role, 401 without authUser, 403 with role message). Ownership helpers `isSameId`/`isOwner`/`assertOwner` (403 `You do not own this resource`) and `getAuthUserId` (401 if absent).
- `src/types/express.d.ts` — global `Express.Request.authUser?: AuthUser` augmentation (replaces `src/types/.gitkeep`).
- `README.md` — new server README: local dev, full S6 auth-flow contract (JWKS verification, DB-current authorization, guard usage, error table, required issuer env). Full production README polish remains S20.
- `ARCHITECTURE.md` — new "Authentication verification (S6)" section; copied byte-identical to `pixelmart-client/ARCHITECTURE.md` in the client sync commit.
- `package.json` / `package-lock.json` — added `jose` ^6.3.1.
- `AGENTS.md` — sequencing sentence updated (S6 done, S7 next).

History — files changed at S5:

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

## Tests + results (S20)

- `npm run typecheck:api` — exit 0 (entrypoint + src under the second tsconfig). `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Entrypoint smoke (temp script, deleted after; the REAL `api/index.ts` handler driven through a plain node http server on :5056, not the dev server): **4/4 PASS** — `GET /api/health` 200 with `database: connected` (connect middleware works), `GET /api/products?pageSize=2` 200, `GET /api/home` 200, unknown route 404 JSON.
- Not run locally: `vercel build`/actual Vercel deploy (needs the owner's Vercel project/link); config follows the documented Express-on-Vercel pattern and is covered by the entrypoint smoke.

History — S19 tests:

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Live harness (temp script, deleted after; built API): **8/8 PASS** — AI 31st request **429** with JSON message + draft-8 `RateLimit` header; upload 41st request 429; oversized JSON → **413** (not 500); Helmet `nosniff` and no `x-powered-by` intact.
- Production CORS audit (second instance, `NODE_ENV=production`, `CLIENT_URL=https://pixelmart-client.vercel.app`): **5/5 PASS** — configured origin echoed 200; localhost origin **403** in production; foreign origin 403; no-Origin passes.

History — C29 tests: server+client typecheck/lint/build exit 0; live check 16/16 (payments safe-field DTO exact keys, search/filter/400/403/401, review search + remove-with-reason + rating recompute, routes, cleanup verified).

History — C28 tests: server+client typecheck/lint/build exit 0; live check 16/16 (admin list/detail/search by id+email/status filter/combined/400s/403/401, routes, cleanup verified).

History — C27 tests (client): typecheck/lint/build exit 0; both admin routes smoke 200; backing endpoints live-verified at S7/S9.

History — C26 tests (client): typecheck/lint/build exit 0; `/dashboard/admin` smoke 200; S16 figures live-verified at S16.

History — C25 tests: server+client typecheck/lint/build exit 0; live check 14 pass + 1 explained harness artifact (dangling seeded buyer id → null buyer, correct DTO behavior); filters/scoping/404/400/401 verified, cleanup verified.

History — C24 tests: server+client typecheck/build exit 0; live check 12/12 (own paid lines only, exact totals/line math, pagination, 400/401, routes, cleanup).

History — C23 tests (client): typecheck/lint/build exit 0; live sequence 10/10 (create→approve→list/detail→edit-to-pending→archive→archived-edit-400, routes 200, cleanup verified).

History — C22 tests (client): typecheck/lint/build exit 0; live sequence check 7/7 (SDK passthrough blob upload + ImgBB preview + pending create, cleanup verified).

History — C21 tests (client): typecheck/lint/build exit 0 (build milestone); `/dashboard/seller` smoke 200; S16 figures live-verified at S16.

History — C20 tests (client): typecheck/lint/build exit 0; both buyer routes smoke 200 on built client; endpoints live-verified at S15/S7/C6.

History — C19 tests: server+client typecheck/lint/build exit 0; live check 6/6 (paid transactionId on list+detail, pending null, purchases route serves, cleanup verified).

History — C18 tests (client): typecheck/lint/build exit 0; S16 endpoint live-verified 21/21 at S16; DOM not driven headlessly (C8 guard browser-verified at C8).

## Tests + results (S18)

- `npx tsc --noEmit` — exit 0 (after fixing seed typing: proper `IUser`/`IProduct` types, `listIndexes()` count). `npm run build` — exit 0.
- `npm run seed` run 1: `6 categories, 2 sellers, 3 buyers, 8 products, 6 reviews, 8 blobs created; 18 indexes ensured`. Run 2: all zeros created (fully idempotent). `NODE_ENV=production node dist/seed.js` → refusal message + **exit 1**, no writes.
- API verification (temp script, deleted after; built server): **6/6 PASS** — all 6 seed categories public; home feeds include Aurora + both seed sellers as creators; search finds Aurora with recomputed `avgRating 4.5 / ratingCount 2`; its 2 seed reviews list with buyer names; PixelCraft seller profile shows `productCount 4`. Seed data left in dev DB by design (see Files).

History — S16 tests:

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Live harness (temp script outside repo, deleted after; sign-ups staged buyer×2/seller×2/admin + cross-month seeded orders/payments/reviews/products, built API): **21/21 PASS** — role guards (401/403×3); buyer exact (2 purchases, $215 spent, 3 downloadable, 1 live review — removed excluded, newest paid first); seller exact (status counts 5/2/1/1/1, 7 units, $270 gross, $27 commission, $243 net, weighted avgRating 4.0, monthly now 5u/$150 + −2mo 2u/$120 with 6 zero-filled labeled buckets, best sellers P1 4u/$240 > P2 3u/$30); seller2 isolation ($5 gross); admin baseline-deltas exact (verified revenue +$275 pending excluded, monthly revenue/registrations, category distribution incl. zero-count category). First run failed 3 checks on harness mistakes (distinct-product miscount, post-signup baseline timing, `category` vs `categories` collection) plus one real nit — legacy null-role users leaked a `"null"` key into `usersByRole`, fixed in the controller; reran clean. Cleanup verified.

History — C17 tests (client): typecheck/lint/build exit 0; live smoke on built servers — seller page renders seeded approved product (pending absent), become-seller guard skeleton; 2 raw-HTML/status artifacts explained in client status (SSR text separators; streamed notFound() serves 200 + not-found UI, same as C13 product page).

History — C16 tests (client): typecheck/lint/build exit 0; DOM interaction not driven headlessly (S15 endpoints live-verified 36/36 at S15).

## Tests + results (S15)

- `npx tsc --noEmit` — exit 0 (after fixing `Review.create` document typing). `npm run build` — exit 0.
- Live harness (temp script outside repo, deleted after; real private Blob `put` of test content + sign-ups staged buyer/buyer2/seller/admin + DB-seeded paid/pending orders, built API): **36/36 PASS** — downloads: 401/403 seller/403 non-purchaser/403 pending-only, **200 exact bytes + attachment/length headers for the paid owner**, unknown+invalid 404, missing-blob 404. Reviews: 401, seller-role 403, unpaid 403, pending-only 403, own-product 403, rating-6 400, create 201 + `avgRating` 5/1, duplicate 409, public list, patch-other 403, patch-empty 400, patch-own 200 → 3/1, admin-list buyer 403, remove-no-reason 400, remove 200 (→0/0, excluded publicly, flagged in `/me`, patch-removed 409, re-remove 409), own delete 200, re-review 201 → 4/1, admin rating filter. First run hit Better Auth signup 429 (rate limit) — harness retry/backoff added, reran clean. Cleanup verified (users/orders/reviews/products/category deleted; test blob `del`eted).

History — C15 tests (client): typecheck/lint/build exit 0 (success/cancelled dynamic routes); route smoke 6/6 PASS on built servers (SSR skeleton on success page, missing-reference state on cancelled without orderId). Full Stripe browser redirect not driven headlessly (legs verified at S14 + here).

## Tests + results (S14)

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Live harness (temp script outside repo, deleted after; real sign-ups + seeded products, buyer order via S13, built API + built client for auth): **17/17 PASS** — checkout-session guards (401/403 seller/403 other buyer); **real Stripe test-mode session created** (201, `cs_…` id, `checkout.stripe.com` URL) with pending Payment recorded at the order total; tampered webhook signature → 400; validly signed `checkout.session.completed` → 200, order paid/completed+`paidAt`, Payment paid+`validatedAt`, `totalSales` A+2/B+1; **replay → `alreadyProcessed` with no double increment**; unhandled event type → 200 ignored; checkout-session on paid order → 409; order detail reflects paid. Webhook events were locally HMAC-signed (`generateTestHeaderString`, same env secret the server verifies with) rather than delivered by `stripe listen`. First run failed on a harness bug (singular `order`/`payment` collection names vs Mongoose plurals — incl. the S13 harness's cleanup having missed the same way, leaving 3 orphan test orders); fixed, orphan-swept (deleted), reran clean. Cleanup verified (users/orders/payments/products/category deleted); the created Stripe test session remains on the owner's test-mode Stripe account (unpaid, expires server-side by Stripe).

History — C14 tests (client): typecheck/lint/build exit 0; cart store harness 8/8 PASS (real store vs localStorage stub: dedupe/99-cap/remove/clear/totals); route smoke 8/8 PASS on built servers (/, /cart, /checkout, /explore 200, SSR skeletons hydration-safe, header cart link). DOM click-through not driven headlessly (S13 endpoint itself live-verified 22/22 at S13). No server tests needed (no server change).

## Tests + results (S13)

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Live harness (temp script outside repo, deleted after; real sign-ups buyer/buyer2/seller staged in DB + seeded category and 4 products — discounted/undiscounted approved, pending decoy, buyer-owned — built API): **22/22 PASS** — unauthenticated 401, seller-create 403; forged `price: 0.01/999` fields ignored → 201 with recomputed `subtotal 170 / discount 40 / total 130` and snapshot price 60 + sellerId + embedded product summary; duplicate productIds merged to quantity 3 (total 180); empty items / invalid productId / unknown product / pending product / quantity 0 / quantity 1.5 all 400; own product 403; buyer list shows exactly own 2 orders paginated, other buyer list empty; own detail 200, other-buyer detail 403, unknown/invalid id 404. First run failed 11 checks due to a harness bug (seeded collection `product` instead of `products` — server correctly returned "Product not found"); fixed harness and reran clean. Cleanup verified (users/orders/products/category deleted); servers stopped.

History — S17 tests:

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- First live harness (temp script, deleted): validation 400s, no-key fallback, and subset hygiene passed, but real recommendations were empty — server log showed upstream **404** for the default `gemini-2.5-flash`. Model-list probe (names only) + per-model generation probes (status/text-length only, no key/body printed) found 2.5 models retired for new keys and `gemini-flash-lite-latest` returning 200 with correct JSON. Default switched accordingly (env-overridable).
- Focused retest (temp script, deleted; seeded 3 approved + 1 pending decoy): **ALL_PASS** — query "vector icon pack for a mobile app dashboard" → HTTP 200 `Recommendations fetched` with **2 semantically correct picks (Vector Icon Pack, Dashboard UI Kit)**, every id in the seeded-approved set, pending decoy excluded, DTO hides `storageKey`, no upstream-failure log line; seed cleaned up. The earlier full harness's other cases (400s, empty-catalog-equivalent no-key fallback on a second instance, DTO hygiene) stand from the first run.

History — S12 tests: tsc/build exit 0; live harness 25/25 PASS (discovery filters/sorts/pagination + home feeds).

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Live harness (temp script outside repo, deleted after; DB-seeded sellers/categories/7 products incl. pending+rejected decoys with extreme stats/reviews, built API): **25/25 PASS** — default list approved-only newest-first + pagination shape; public DTO hides `storageKey`/`rejectionReason` and embeds seller; tag text-search + category filter; **all query params combined** (search+category+price range+rating+fileType+sort+pagination) returns exactly the matching product; price-desc / best-selling sorts (pending 99999-sales decoy excluded); rating & sellerId filters; 400s for min>max, rating>5, invalid categoryId, page=0; detail approved 200 / pending 404 / invalid 404; home featured/trending/recent firsts correct, creators aggregation A(3) before B(2), latestReviews exactly 4 with the newest-on-pending review excluded and real newest-approved first; seeded docs cleaned up by id.

History — S11 tests: tsc/build exit 0; live harness 28/28 PASS (admin moderation incl. Blob delete).

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Live harness (temp script outside repo, deleted after; real seller/admin sign-ups staged in DB, built API): **28/28 PASS** — admin list unauthenticated 401 / seller 403; both pending products listed; status filter, name search, invalid status/categoryId 400s; approve-as-seller 403; approve 200 + re-approve 409; reject blank reason 400, reject with reason stored and visible to the seller via own detail; approve-rejected 409; **hard delete removes the document and its private Blob file** (verified via Blob `list` — no blob remains for the deleted product; seller detail then 404); admin archive + seller archived-filter listing; unknown approve 404; cleanup verified (products/users/category deleted, store swept).

History — S10 tests: tsc/build exit 0; product matrix + Blob token issuance passed, real private upload via SDK `handleUploadUrl` flow verified, test blob deleted.

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Live harness (temp script outside repo, deleted after; real sign-ups staged to sellers in DB, built API on port 5000): product matrix **all PASS** — create unauthenticated 401 / buyer 403 / inactive category 400 / unknown category 404 / discount≥price 400 / wrong-prefix storageKey 400; valid create 201 with forced `pending`, token sellerId, `totalSales` 0 despite forged fields, `fileType` lowercased; own list isolation (other seller sees none); other-seller update 403; own price update stays pending; DB-approved product edit → back to `pending` with rejection reason cleared; delete archives (idempotent), archived edit 400; cleanup verified (products/users/categories deleted). Blob: buyer token-request 403, missing pathname 400, wrong prefix 400, seller token issued 200 — then a **real private upload through the SDK `upload()` flow** (`handleUploadUrl` + seller Authorization header → our passthrough) succeeded with matching pathname (focused follow-up harness, since `@vercel/blob` v3 `upload()` has no pre-issued-token option and always fetches via `handleUploadUrl`).
- Blob cleanup: first `del()` attempt in-harness failed access-denied because the harness parsed the owner's **quoted** `.env` value raw (dotenv strips quotes server-side, which is why issuance worked); a follow-up cleanup listed `products/` (1 test blob), deleted it with the quote-stripped token, and verified the store empty under that prefix. No test blobs remain.

History — S9 tests: tsc/build exit 0; live harness 27/27 PASS (applications lifecycle + transactional approve).

- `npx tsc --noEmit` — exit 0 (after fixing transaction-captured variable narrowing). `npm run build` — exit 0.
- Live harness (temp script outside repo, deleted after; real sign-ups + DB-staged admin, built API on the owner-configured port): **27/27 PASS** — submit unauthenticated 401 / admin-role 403 / blank fields 400; own-status null before applying; submit 201 pending; duplicate pending 409; own-status pending; buyer denied admin list; admin list/detail with applicant email; unknown detail 404; approve-as-buyer 403; reject without reason 400; reject with reason stored; approve-rejected 409; own status shows rejection; resubmit 201; **approve 200 + DB role flipped to seller in the same transaction** (verified directly in Mongo; Atlas transaction support confirmed live) and the pre-approval JWT resolves `seller` via `/me` (DB-current authz); re-approve 409; unrelated user own-status null; cleanup verified (2 applications + 3 users deleted).

History — S8 tests: tsc/build exit 0; live harness 23/23 PASS (categories CRUD/activate/409s).

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Live harness (temp script outside repo, deleted after; real sign-ups + DB-staged admin, built API): **23/23 PASS** — public list 200; create unauthenticated 401 / buyer 403 / blank name 400; admin create 201 active; duplicate + different-case duplicate 409; public list contains it; rename 200; deactivate removes it publicly while admin `/all` still shows it (buyer 403 / unauthenticated 401 on `/all`); reactivate restores it publicly; unknown/invalid id 404; non-boolean status 400; test category + users deleted after. The S10 inactive-category gate (`assertCategoryActive`) is implemented but only exercisable once product endpoints exist at S10.

History — S7 tests: tsc/build exit 0; live harness 29/29 PASS (users/admin/last-admin/ImgBB).

- `npx tsc --noEmit` — exit 0 (after fixing Express-Response/fetch-Response name collision, Buffer→BlobPart typing, Mongoose 9 `FilterQuery` import, Express 5 param typing). `npm run build` — exit 0.
- Live harness (temp script outside repo, deleted after; real Next auth sign-ups ×2 + built API on :5058, DB mutations via Mongo for role staging, both test users deleted after): **29/29 PASS** — `/me` 401 unauthenticated, safe DTO (no password field), PATCH whitelist (name/phone updated; injected role/status/email ignored), empty/blank-name 400; public seller 404 for buyer → 200 after promotion with no email/phone + productCount 0; seller denied admin list; admin pagination + email search + invalid-page 400; ImgBB no-file 400, text-bytes 400 unsupported, >4MB 413, unauthenticated 401, **valid 1×1 PNG 200 with https URL**; last-active-admin demote/block both 400, demote succeeds once a second admin exists; block → same JWT 403 blocked, unblock → 200; role change to seller 200, invalid role 400, unknown user 404; cleanup verified (2 users deleted).
- Note: the valid-PNG check uploaded one tiny test image to the owner's ImgBB account (proxy intentionally omits the delete URL, so it remains on the account until deleted from the ImgBB dashboard).

History — S6 tests: tsc/build exit 0; real-JWT harness 15 PASS + 1 SKIP (expired-token forge inconclusive — key encrypted at rest).

- `npx tsc --noEmit` — exit 0. `npm run build` — exit 0.
- Real-token inspection first (temp script, deleted after; claim **names/kinds only**, no values): JWT header `alg=EdDSA` + `kid`; payload keys include `aud, exp, iat, iss, sub` (+ user claims); `iss` origin = `http://localhost:3000`; `sub` is a string; `exp` present. Throwaway user deleted after.
- Live middleware harness (temp test app mounting ONLY the dist auth middleware + real Next auth server; deleted after): **15 PASS + 1 SKIP** — no header 401 `Authentication token is required`; garbage token 401; real buyer JWT → 200 (role buyer from DB); `verifyBuyer` passes buyer, `verifySeller`/`verifyAdmin` 403 with role messages; after DB update `role=seller` the **same JWT** passes seller guard and is denied by buyer guard (proves DB-current authorization); after DB `status=blocked` the same JWT → 403 `Your account is blocked`; test user cleaned up. Test app injected `BETTER_AUTH_URL`/`CLIENT_URL=http://localhost:3000` via process env (server `.env` currently has neither — see Env needs).
- SKIP (honest): expired-token forgery was **not** executed — the stored JWKS private key is opaque/encrypted at rest (format probed by metadata only: 253-byte binary after decoding; no key material read/printed beyond types/lengths). Expiry rejection relies on `jose` `jwtVerify` exp enforcement inside the same catch that the garbage-token 401 case exercised.
- Server `.env` name-presence check (values never printed): `BETTER_AUTH_URL: MISSING`, `CLIENT_URL: MISSING` in server `.env` at S6 time.

History — S5 tests: tsc/build exit 0; offline validation + live Atlas index verification passed (text index confirmed via metadata).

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

- Resolved: owner added server `.env` `IMGBB_API_KEY`, `BETTER_AUTH_URL`, `CLIENT_URL` (all name-verified present at S7 start; values never printed/read by the agent). S7 tests ran against the real loaded env (no injection needed).
- Resolved at S10: owner created the free private Vercel Blob store and set server `BLOB_READ_WRITE_TOKEN` (name-verified present; value never printed). Live token issuance + private upload verified; test blob deleted. Upcoming gates: S14 Stripe keys, S17 `GEMINI_API_KEY`. Rate limiting for upload/AI is S19 hardening.
- Resolved by S9: server `BETTER_AUTH_URL`/`CLIENT_URL`/`IMGBB_API_KEY` all set locally (owner-added at S7); S9 needed no new secrets. Client `NEXT_PUBLIC_API_URL` is now also set locally (owner, port 5000) per the C8 recheck.
- Upcoming gates: S6 needs C5 JWT live (`BETTER_AUTH_URL` = client origin; `CLIENT_URL` for CORS at S4), S7 `IMGBB_API_KEY`, S10 `BLOB_READ_WRITE_TOKEN`, S14 Stripe keys, S17 `GEMINI_API_KEY`. Client-side copy of `MONGODB_URI` in client `.env.local` is still needed at C5.

## Known issues

- Discrepancy vs master plan §1 (historical): the plan audited this repo as not-a-git-repo with no code; the placeholder `9cc9d71 first commit` predated the plan steps and did not count as S1. S1 is now genuinely implemented (above).
- Express 5 is installed (latest); S4+ middleware/error-handling was written against Express 5 APIs (async errors auto-forward to the central handler).
- Server `.env` lacks `BETTER_AUTH_URL`/`CLIENT_URL` (checked by name at S6) — protected routes fail closed (500) until the owner adds them locally; see Env needs.
- Root `PixelMart/` workspace md files are 2-line pointers to the in-repo canonical docs (root is never a git repo).

## Handoff

- Exact commit message for the last completed step (S20): `docs(server): add vercel production entrypoint and readme` (`d381db8`); C30 client commit is in the client repo (`docs(client): finalize readme and production readiness`).
- `Git committed: YES` — owner instruction ("commit and continue") overrides the plan's default never-commit handoff. The real `.env` was never staged (gitignored).
- Next step: none planned in the master plan — owner deployment remains.
