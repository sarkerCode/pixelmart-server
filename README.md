# PixelMart Server

Express + TypeScript API for PixelMart, a digital-product marketplace:
auth-verified users (JWT from the Next.js client), seller product
management with private file storage, orders, Stripe payments,
downloads, reviews, and dashboard aggregations.

See `DEVELOPMENT_ROADMAP.md` for the S1–S20 plan and `ARCHITECTURE.md`
for the system design. The authentication flow below is the S6 contract
every protected route builds on.

- **Live API:** https://pixelmart-server-pro.vercel.app
- **Stack:** Node.js, Express 5, TypeScript (strict), MongoDB Atlas via
  Mongoose 9, Node `crypto` (JWKS JWT verification), Stripe, Vercel Blob,
  Multer + ImgBB proxy, Gemini (AI recommendations), Zod validation,
  Helmet, CORS allowlist, express-rate-limit.
- **Companion client:** `pixelmart-client` (Next.js 16, Better Auth).

## Local development

```bash
npm install
cp .env.example .env   # then set values locally (never commit .env)
npm run dev            # tsx watch on PORT (default 5000)
npm run build          # tsc -> dist/
npm run start          # node dist/server.js
```

Scripts: `dev`, `build`, `start`, `typecheck`, `typecheck:api` (checks the
Vercel entrypoint), `seed` (dev-guarded demo data, below).

Verify locally: `npx tsc --noEmit && npm run build`, then
`GET /api/health` returns database state.

## Environment variables

Names only here; values live in your local `.env` / Vercel settings (see
`ENV_SETUP.md`):

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | yes | Atlas connection string |
| `CLIENT_URL` | prod | CORS allowlist origin (+ JWT issuer fallback) |
| `BETTER_AUTH_URL` | auth | Client origin issuing JWTs (JWKS) |
| `NODE_ENV` / `PORT` | no | Defaults `development` / `5000` |
| `IMGBB_API_KEY` | uploads | Server-side ImgBB proxy |
| `BLOB_READ_WRITE_TOKEN` | files | Private Vercel Blob store (product files) |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | payments | Checkout + webhook verification |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | AI | AI recommendations (model optional) |

## Deployment (Vercel)

This repo is its own Vercel project (preset **Other**): `api/index.ts`
exports the serverless handler (caches the Mongo connection on
`globalThis`, then delegates to the Express app) and `vercel.json`
rewrites every path to `/api/index` (60s max duration). Set the env vars
above for Production. The Stripe webhook endpoint is
`https://<server-domain>/api/payments/webhook`; use that endpoint's
Dashboard signing secret (matching test/live mode) for
`STRIPE_WEBHOOK_SECRET`. The companion client is a separate project.

Optional dev seed: `npm run seed` inserts demo categories, 2 sellers,
3 buyers, 8 approved products (with tiny placeholder Blob files when
`BLOB_READ_WRITE_TOKEN` is set) and reviews, and ensures indexes.
It is idempotent (re-runs reuse natural keys) and refuses
`NODE_ENV=production` unless `--force` is passed. Seed users are
display-only accounts (no passwords — they cannot sign in).

## Authentication flow (S6)

Auth lives in the **client** (Better Auth inside Next.js, C5); this server
only **verifies** tokens. Users can never self-assign `role`/`status`
(Better Auth `additionalFields` with `input:false`, defaults
`buyer`/`active`).

1. The user signs in through the client (`/api/auth/*`, session cookie).
2. The client fetches a short-lived JWT from `GET <client-origin>/api/auth/token`
   (the client `lib/api.ts` does this automatically) and calls this API with
   `Authorization: Bearer <jwt>`.
3. `verifyToken` (`src/middleware/auth.ts`) verifies the JWT with Node's
   built-in `crypto` (no JWT library — `jose` is ESM-only and crashes under
   Vercel's CommonJS bundling with `ERR_REQUIRE_ESM`):
   signature against the remote JWKS at `<issuer>/api/auth/jwks`
   (fetched via `fetch`, cached for 5 minutes), **issuer** must equal the
   configured client origin, and expiry is enforced explicitly. Accepted
   algorithms: `EdDSA` (Better Auth's default signing key) and `ES256`.
4. On a valid JWT, `verifyToken` loads the **current** `role`/`status` from
   the mirrored `user` collection by the token subject (`sub`). Role/status
   claims inside the JWT are issuance-time snapshots and are **never**
   trusted for authorization — blocking a user or changing their role
   takes effect on the very next request.
5. Role guards run after `verifyToken`:

   ```ts
   router.get("/me", verifyToken, handler);
   router.post("/products", verifyToken, verifySeller, handler);
   router.get("/admin/users", verifyToken, verifyAdmin, handler);
   ```

   `verifyBuyer` / `verifySeller` / `verifyAdmin` require an exact role
   match. Ownership checks use `assertOwner` / `isOwner` / `getAuthUserId`
   from the same module (403 `You do not own this resource`).

### Error contract

All errors use the central handler: `{ success: false, message }`.

| Situation | Status | Message |
|---|---|---|
| No `Authorization` header | 401 | `Authentication token is required` |
| Malformed header, bad signature, wrong issuer, expired, unknown/deleted user | 401 | `Invalid authentication token` / `Invalid or expired token` |
| Blocked user (current DB status) | 403 | `Your account is blocked` |
| Wrong role for the route | 403 | `Buyer access required` / `Seller access required` / `Admin access required` |
| Not the resource owner | 403 | `You do not own this resource` |
| JWT issuer not configured on this server | 500 | `Authentication is not configured` |

### Required server env for auth

Set in `pixelmart-server/.env` (names only here; see `ENV_SETUP.md`):

- `CLIENT_URL` — the client origin that issues JWTs and drives the CORS
  allowlist (`http://localhost:3000` locally, the deployed client domain in
  production). This is the authoritative issuer origin.
- `BETTER_AUTH_URL` — documented alias/fallback when `CLIENT_URL` is unset.

Until at least one of them is set, protected routes fail closed with the
500 above; `/api/health` and other public routes keep working.

## Hardening (S19)

- Rate limits (15-min window, per client IP): `POST /api/ai/recommend`
  30 requests; `POST /api/uploads/*` 40 requests → `429 {success:false,message}`.
  In production `trust proxy` is enabled so the real client IP is used behind
  Vercel.
- JSON bodies are capped at 1 MB → `413 Request body is too large`
  (binaries never pass through the JSON parser — Blob uploads are direct).
- Production CORS is the exact `CLIENT_URL` origin only (localhost is
  never allowed with `NODE_ENV=production`); a missing `CLIENT_URL` logs a
  startup warning because browser requests would then all be rejected.
- Every mutating route is auth + role guarded, and every request body/query
  is zod-validated; responses never include secrets or payment internals.

## Routes so far

- `GET /api/health` — `{ success, data: { status, database, timestamp } }`;
  200 only when MongoDB is connected, otherwise 503 degraded.
- `GET /api/users/me`, `PATCH /api/users/me` (auth; whitelist
  name/phone/bio/image only — role/status/email can never be self-set).
- `GET /api/users/sellers/:id` (public seller profile; approved-product count).
- `GET /api/users`, `PATCH /api/users/:id/role`, `PATCH /api/users/:id/status`
  (admin; pagination + search; last active admin cannot be demoted/blocked).
- `POST /api/uploads/imgbb` (auth; multipart `image` ≤4MB, sniffed
  jpeg/png/gif/webp/bmp, server-only ImgBB key, returns hosted URLs only).
- `GET /api/categories` (public, active only, alphabetical);
  `GET /api/categories/all`, `POST /api/categories`,
  `PATCH /api/categories/:id`, `PATCH /api/categories/:id/status`
  (admin; activate/deactivate via `{isActive}`; duplicate names → 409).

- `POST /api/seller-applications` (buyer; one pending at a time),
  `GET /api/seller-applications/me` (own latest status),
  `GET /api/seller-applications`, `GET /api/seller-applications/:id`,
  `PATCH /:id/approve` (transactional role flip), `PATCH /:id/reject`
  (reason required) — admin routes behind `verifyAdmin`.

- Seller products (auth + seller role): `POST /api/products` (forced
  `pending`, active-category + own-prefix `storageKey` checks),
  `GET /api/products/me(/:id)`, `PATCH /api/products/:id` (any content
  edit returns it to `pending`), `DELETE /api/products/:id` (soft archive).
- `POST /api/uploads/blob-token` (seller) — issues a short-lived Vercel
  Blob client token for direct-to-Blob product-file uploads (private
  store, ≤100MB, pathname confined to `products/<sellerId>/…`).

- Admin product moderation: `GET /api/products/admin` (all statuses,
  status/category/search filters + pagination), `GET /api/products/admin/:id`,
  `PATCH …/approve`, `PATCH …/reject` (reason required, stored for the
  seller), `PATCH …/archive`, `PATCH …/restore` (archived → approved),
  `DELETE …` (hard delete + Blob cleanup).

- Public discovery: `GET /api/products` (approved only; `$text` search
  over name/description/tags + category/seller/price/rating/fileType
  filters + price±/recent/best-selling sorts + pagination
  `{data,total,page,pageSize,totalPages}`), `GET /api/products/:id`
  (approved only, else 404). Public DTOs embed a seller summary and
  never expose `storageKey`/`rejectionReason`.
- `GET /api/home` — featured (top-rated, 6), trending (top sales, 6),
  recent (6), creators (approved-product-count aggregation),
  latestReviews (newest 4 on approved products, with buyer/product).

- `POST /api/ai/recommend` `{query}` (public) — loads up to 50 approved
  products, asks Gemini (`GEMINI_MODEL` env or default
  `gemini-flash-lite-latest`, 15s timeout) to rank them, then
  **re-validates every returned id against the DB** (approved only,
  order preserved) and returns public DTOs as `data.recommended`.
  Missing key / timeout / upstream / parse failures degrade gracefully
  to HTTP 200 `{data:{recommended:[]}}` with an explanatory message.

- Orders (buyer): `POST /api/orders` `{items:[{productId, quantity?}]}` —
  prices are **recomputed from the DB** (client-sent price fields are
  ignored/stripped): `subtotal` at list price, `discount` = summed
  `discountPrice` savings, `total` = effective amount; items are
  snapshotted with `sellerId` + effective unit price; duplicate
  productIds merge by quantity; missing/unapproved products → 400,
  own product → 403. `GET /api/orders` (own only, newest first,
  paginated `{orders, pagination}`), `GET /api/orders/:id` (own only;
  another buyer's order → 403). Item DTOs embed a product summary
  `{id, name, image, fileType}` and the latest paid `transactionId`.
- Admin order views (C28, read-only): `GET /api/orders/admin`
  (`search` = order id or buyer email/name, `status` = payment
  pending/paid/failed or order completed/cancelled, paginated, each order
  with `buyer {id,name,email}`), `GET /api/orders/admin/:id` (any order
  + buyer). There is deliberately no endpoint to mark an order paid.

- Payments (Stripe, S14): `POST /api/payments/checkout-session` `{orderId}`
  (buyer, own pending order) creates a hosted Checkout Session priced from
  the server order snapshot (`metadata.orderId`, success/cancel URLs carry
  `orderId` back to the client checkout pages), stores a pending Payment
  keyed by session id, returns `{orderId, sessionId, url}` for redirect.
  `POST /api/payments/webhook` (raw body, signature-verified) on
  `checkout.session.completed` / `async_payment_succeeded`: in one
  transaction marks Payment paid (`validatedAt`), order
  paid/completed (`paidAt`), and increments each product's `totalSales` —
  exactly once (status-guarded + unique `transactionId`); replays return
  `200 {alreadyProcessed:true}`. Redirects are never proof of payment.
  Server env: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (each enforced
  at use; missing → 500 `Payments are not configured`).
- Admin payments monitor (C29, read-only): `GET /api/payments/admin`
  (admin) — `transactionId` search, status filter, pagination; safe
  fields only (id, transaction, gateway, amount, status, validatedAt,
  createdAt + minimal order summary).

- **Payments limitations (scope decision, B8):** no refund or
  order-cancellation endpoints exist — paid orders cannot be refunded or
  cancelled through the API (`orderStatus: "cancelled"` is defined but
  unreachable), and seller earnings are reporting estimates with no payout
  rail. Webhook handling covers successful payments only.

- Downloads (buyer, S15): `GET /api/downloads/:productId` — requires a
  **paid** order containing the product (else 403; unknown product 404),
  then streams the private Blob server-side via
  `get(storageKey, {access:"private"})` with attachment headers. The Blob
  token/URL is never exposed; a missing blob reads as 404.
- Reviews (S15): `POST /api/reviews` `{productId, rating, comment}` —
  buyer-only, **paid-only**, never your own product (403s), one per
  buyer/product (409); `GET /api/reviews/product/:id` public paginated
  list; `GET /api/reviews/me` own reviews (incl. removed, flagged);
  `PATCH`/`DELETE /api/reviews/:id` own only. Every change recomputes the
  product's `avgRating`/`ratingCount`. Admin: `GET /api/reviews`
  (productId/rating/search filters) and `PATCH /api/reviews/:id/remove`
  `{reason}` — a soft-remove (`removedAt/removedBy/removalReason`) that
  excludes the review from public lists and ratings (`409` if repeated).
  Seller read-only list (C25): `GET /api/reviews/seller` (seller role) —
  live reviews on the caller's own products, optionally `productId`
  (must be theirs, else 404) and `rating`, paginated with buyer/product
  summaries.

- Dashboard stats (S16, all `$aggregate`, ownership-scoped):
  `GET /api/stats/buyer` — paid purchases count, total spent, distinct
  downloadable products, live review count, 5 recent paid orders (S13
  DTOs). `GET /api/stats/seller` — `productsByStatus`, units sold and
  gross from paid order items, `commission` (10%) / `netEarnings` (90%),
  rating-count-weighted `avgRating`, zero-filled last-6-months
  `monthlySales [{month,label,units,gross}]`, top-5 `bestSellers`.
  `GET /api/stats/admin` — `usersByRole`, product totals/by-status,
  `totalOrders`, webhook-verified revenue (paid Payments), zero-filled
  monthly revenue + registrations series, `categoryDistribution`
  (zero-product categories included).
  `GET /api/stats/seller/sales` (C24 companion) — the seller's paid order
  lines, newest first and paginated, each with order id/date, product
  summary, quantity, gross, 10% commission and 90% net, plus scoped
  totals and pagination.

Everything else (seed, hardening, …) lands in the S18+ steps of
`DEVELOPMENT_ROADMAP.md`.
