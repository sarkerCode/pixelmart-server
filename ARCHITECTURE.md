# PixelMart — Architecture

Canonical plan: `C:\Users\RuKu\.opencode\plan\pixelmart-master-plan.md` §2–§3, §8–§9. This file is kept identical in both repos as a docs-only mirror; implementation lands in the numbered steps of `DEVELOPMENT_ROADMAP.md`.

## System shape (locked decisions D1–D6)

- **Two repos, Vercel only.** `pixelmart-client` → Vercel project 1 (Next.js preset). `pixelmart-server` → Vercel project 2 (preset Other): Express app exported from `api/index.ts` + `vercel.json` rewrites to `/api/index`; Mongoose connection cached in `globalThis` for serverless reuse. The root `PixelMart/` folder is a local workspace only, never a repo.
- **Auth (D6):** Better Auth inside Next.js (`app/api/auth/[...all]`, MongoDB adapter, JWT plugin). Express verifies JWTs via JWKS from the client origin (`CLIENT_URL`, falling back to `BETTER_AUTH_URL`); `role`/`status` are Better Auth `additionalFields` with `input:false` (defaults `buyer`/`active`) — users can never self-assign role.
- **Private product files (D3):** Vercel Blob, free tier, **private blobs**. Browser uploads direct via `@vercel/blob/client` using a short-lived client token issued by a seller-only Express endpoint (bypasses the Vercel 4.5MB serverless body limit). MongoDB stores only the blob pathname/key (`storageKey`). Downloads are served only after a paid-order ownership check (S15); never expose the token or a public URL. Fallback if free quota/private-download API blocks: Cloudinary — only with owner approval at the S10 gate.
- **ImgBB (D5):** server-side proxy only — Express `POST /api/uploads/imgbb` forwards to ImgBB with the server-only `IMGBB_API_KEY`, validates type/size, rate-limited. Never `NEXT_PUBLIC_…IMGBB…`. Client compresses images <4MB before upload.
- **Payments:** Stripe Checkout Session created from a server-validated order (prices recomputed from DB at S13); `POST /api/payments/webhook` uses the raw body for signature verification, is idempotent, and on `paid` records the Payment, marks the order paid, and increments product `totalSales`. A browser redirect is never proof of payment.
- **Font (D4):** Inter (primary sans via `next/font/google`, headings 650–750) + Geist Mono retained for numbers/code. Geist Sans is replaced at C2.

## Data model (implemented at S5, mirrored in both repos' docs)

User mirror (`role: buyer|seller|admin`, `status: active|blocked`, phone, bio — mirrors the Better Auth `user` collection, same `_id`), Category, Product (`status, sellerId, categoryId, price, discountPrice, tags, fileType, fileSize, storageKey, totalSales, avgRating, rejectionReason`), Order (buyerId, items[] snapshot of sellerId+price, subtotal/discount/total, paymentStatus, orderStatus), Payment (orderId, transactionId, gateway, amount, status, validatedAt), Review (buyerId, productId unique pair, rating, comment), SellerApplication (userId, storeName, storeDescription, status, reason).

Indexes: product status+category, price, `-totalSales`, `-createdAt`, sellerId; text index on name/desc/tags; order buyerId+createdAt; review productId. Dashboard statistics are server-side `$aggregate` only (S16) — never computed client-side.

## Design system (Plan-3 tokens, adopted at C2)

Primary `#7563ED`, hover `#6250D8`, Navy `#171B32`, Mint `#65D8C0`, Lavender `#A99AFF`, bg `#F7F8FC`, card `#FFFFFF`, secondary surface `#F0F1F8`, text `#20243A`, muted `#74798E`/`#9296A8`, border `#E4E6EF`. Semantic: success `#16A34A`, warning `#D97706`, error `#DC2626`, info `#2563EB`. Cards 12–16px radius, inputs 10px, container max-w 1200–1320px, sidebar 250–270px, animations 150–250ms. Dashboards: Buyer white/indigo · Seller white/indigo+mint · Admin navy sidebar + white content. Dark mode = navy surfaces (not inverted light). No arbitrary colors outside tokens; no glassmorphism/excess gradients. Equal card heights + fixed image aspect (`aspect-[4/3]`), one heading style, same button style site-wide, X (new) logo not Twitter bird.

## Authentication verification (implemented at S6)

Better Auth (in Next.js, C5) issues session cookies and, via its JWT plugin, short-lived EdDSA JWTs from `GET /api/auth/token`. The client sends them as `Authorization: Bearer <jwt>` to this Express API. `verifyToken` (`src/middleware/auth.ts`) verifies the signature against the remote JWKS at `<issuer>/api/auth/jwks` (Node `crypto`, cached 5 minutes — no JWT library, since ESM-only `jose` crashes under Vercel's CommonJS bundling), enforces issuer = configured client origin (`CLIENT_URL`, falling back to `BETTER_AUTH_URL`) and expiry, then loads the **current** `role`/`status` from the mirrored `user` collection — JWT role/status claims are issuance-time snapshots and are never trusted, so blocking (403) and role changes apply immediately; unknown/deleted users get 401. `verifyBuyer`/`verifySeller`/`verifyAdmin` then require an exact role, and `assertOwner`/`isOwner` helpers guard resource ownership. Full contract (endpoints, error table, required env) lives in `pixelmart-server/README.md`.

## Deployment (both Vercel projects, free tier)

- Set all §7 env vars per project (Production). Server `CLIENT_URL` = client domain (also JWT issuer for JWKS); client `NEXT_PUBLIC_API_URL` = server domain (no trailing slash).
- Google OAuth: add prod callback `<CLIENT>/api/auth/callback/google`. Stripe webhook endpoint → `<SERVER>/api/payments/webhook` (test mode first).
- Verify: no CORS/404/504, refresh every route (public + private per role), login persistence, webhook delivery, Blob download after purchase.
- Free-tier watch: Vercel hobby limits + Blob free quota; serverless 4.5MB body limit (mitigated by direct Blob upload + ImgBB compression).
