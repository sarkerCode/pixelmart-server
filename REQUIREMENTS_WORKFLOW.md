# PixelMart requirements-fix workflow (created 2026-12-24)

Queue from the 2026-12-24 audit of the app against the assignment requirements.
**Any agent can continue**: open this file, take the first `[ ]` step, do exactly that one
step, verify, commit, tick it. One step = one commit in the listed repo.

The earlier bugfix queue (`BUGFIX_WORKFLOW.md`, same repos) is still open too — steps there
(S2–S4, S9–S16, C3–C21 minus done) remain valid; this file only adds requirement gaps.

## Rules for every step

1. Session start per the repo's `AGENTS.md` (+ this file + `PROJECT_STATUS.md`).
2. Never read/print/edit `.env*` values. Never deploy unless the owner asks in that session.
3. Change only the files listed for the step. No unrelated refactors, no schema/data changes
   beyond what the step says.
4. Verify **before** committing:
   - `pixelmart-server`: `npx tsc --noEmit && npm run build && npm test`
   - `pixelmart-client`: `npm run typecheck && npm run lint`
5. Commit with the exact message in the table. Tick `[x]` here and note it in
   `PROJECT_STATUS.md` at session end (both repos).
6. If a step fails twice, mark `[!]` with the error and move on.

Legend: `[ ]` todo · `[x]` done · `[!]` blocked

## Server steps (`pixelmart-server`)

| ID | Status | What to fix | Files | Commit message |
|----|--------|-------------|-------|----------------|
| RS1 | [x] | Docs say JWT verification uses `jose` + `BETTER_AUTH_URL` first; code uses `node:crypto` + `CLIENT_URL` first. Update wording (server `README.md`, `ARCHITECTURE.md`; client `ARCHITECTURE.md` mirror gets the same wording in RC17). | `README.md`, `ARCHITECTURE.md` | `docs(server): document node crypto jwt verification` |
| RS2 | [x] | Public products pagination returns `total` but not `totalCount` (Challenge 2 wording). Add `totalCount: total` next to `total` (keep `total` for compatibility). | `src/modules/product/publicProduct.controller.ts` | `feat(server): include totalCount in product pagination` |
| RS3 | [x] | Missing indexes for frequent queries: add `product {status:1,fileType:1}`, `{status:1,avgRating:-1}`; `payment {status:1,createdAt:-1}`; `order {paymentStatus:1,createdAt:-1}`, `{"items.sellerId":1}`. | `src/modules/product/product.model.ts`, `src/modules/payment/payment.model.ts`, `src/modules/order/order.model.ts` | `feat(server): add query indexes for filters and stats` |
| RS4 | [x] | Buyer overview has no recent-downloads data (requirement). Add `recentDownloads` (latest paid order items: product name/id, orderId, paidAt) to buyer stats. Needed by RC11. | `src/modules/stats/stats.controller.ts` | `feat(server): include recent downloads in buyer stats` |
| RS5 | [x] | Admin overview lacks a monthly *sales* (units/orders) series — only revenue. Add `monthlySales` (orders + units per month, 6 months) to admin stats. Needed by RC12. | `src/modules/stats/stats.controller.ts` | `feat(server): add monthly sales series to admin stats` |
| RS6 | [x] | Admin products DTO has only `sellerId`; UI shows a truncated ID. Enrich admin product responses with `seller: {id,name,email}`. Needed by RC13. | `src/modules/product/adminProduct.controller.ts` (and its DTO fn) | `feat(server): include seller summary in admin products` |
| RS7 | [x] | Admin payments order summary has only `buyerId`; requirement wants a Buyer column. Enrich with `buyer: {id,name,email}`. Needed by RC14. | `src/modules/payment/payment.controller.ts` | `feat(server): include buyer summary in admin payments` |

## Client steps (`pixelmart-client`)

| ID | Status | What to fix | Files | Commit message |
|----|--------|-------------|-------|----------------|
| RC1 | [x] | Password ≤upper/lower rule is client-form only; direct API sign-up bypasses it. Wrap the Better Auth POST handler: for `sign-up/email`, reject passwords failing length≥6 + upper + lower with 400 `{message}` before delegating. | `app/api/auth/[...all]/route.ts` | `fix(client): enforce password strength on sign-up endpoint` |
| RC2 | [x] | Requirement route `/dashboard/admin/sellers` 404s (actual: `seller-applications`). Add a redirect page to `/dashboard/admin/seller-applications`. | `app/dashboard/admin/sellers/page.tsx` (new) | `feat(client): redirect admin sellers route to applications` |
| RC3 | [x] | No distinct Payment Failed page. Add `kind: "failed"` to `PaymentResult` (heading "Payment failed") + `app/(public)/checkout/failed/page.tsx` mirroring cancelled. | `components/cart/payment-result.tsx`, `app/(public)/checkout/failed/page.tsx` (new) | `feat(client): add payment failed result page` |
| RC4 | [x] | Product Details never shows the category name (DTO has only `categoryId`). Fetch `/api/categories` in the page and render the name. | `app/(public)/products/[id]/page.tsx` | `feat(client): show category name on product details` |
| RC5 | [x] | Navbar label is "Explore"; requirement says "Explore Products". Rename the nav label. | `components/layout/public-header.tsx` | `feat(client): label nav link Explore Products` |
| RC6 | [x] | Footer has only one social link (X, generic `https://x.com`). Add Facebook, Instagram, LinkedIn icon links (keep the custom X glyph). | `components/layout/public-footer.tsx` | `feat(client): add footer social links` |
| RC7 | [x] | Admin Users table lacks the Registration Date column (only in dialog). Add a Joined/Registered column from existing `createdAt`. | `components/dashboard/admin-users.tsx` | `feat(client): show registration date in admin users` |
| RC8 | [x] | Admin Orders shows truncated order IDs that cannot be searched (search needs full ObjectId). Show the full ID. | `components/dashboard/admin-orders.tsx` | `fix(client): show full order id in admin orders` |
| RC9 | [x] | Dashboard shell never renders the user avatar (initials only). Render `user.image` via `next/image` when present, initials fallback otherwise. | `components/layout/dashboard-shell.tsx` | `feat(client): render user avatar in dashboard shell` |
| RC10 | [x] | Framer Motion only in hero. Add a small `Reveal` client wrapper (whileInView fade/slide, reduced-motion safe) and wrap home sections (community, why, how-it-works, seller CTA). | `components/home/reveal.tsx` (new), `app/(public)/page.tsx` | `feat(client): animate home sections on scroll` |
| RC11 | [x] | Buyer overview lacks a Recent Downloads section (needs RS4). Render `recentDownloads` with links to purchases. | `components/dashboard/buyer-overview.tsx`, `lib/types.ts` | `feat(client): show recent downloads on buyer overview` |
| RC12 | [x] | Admin overview lacks a monthly sales chart (needs RS5). Add a units/orders chart next to revenue. | `components/dashboard/admin-overview.tsx`, `lib/types.ts` | `feat(client): chart monthly sales on admin overview` |
| RC13 | [x] | Admin Products shows truncated seller ID instead of a name (needs RS6). Display seller name/email. | `components/dashboard/admin-products.tsx`, `lib/types.ts` | `feat(client): show seller name in admin products` |
| RC14 | [x] | Admin Payments lacks the Buyer column (needs RS7). Add buyer name/email column. | `components/dashboard/admin-payments.tsx`, `lib/types.ts` | `feat(client): show buyer in admin payments` |
| RC15 | [x] | Hero asset preview uses static icon tiles, not real products. Fetch featured products and show real thumbnails (fallback to tiles on error/empty). | `components/home/hero.tsx` | `feat(client): show real product previews in hero` |
| RC16 | [x] | Add-product form has no separate Thumbnail field (first preview doubles as cover). Add an explicit thumbnail picker stored as the first image. Needs a quick design pass first — do last. | `components/dashboard/seller-add-product.tsx`, `components/dashboard/use-preview-images.ts` | `feat(client): add explicit thumbnail field to product form` |
| RC17 | [x] | Client `ARCHITECTURE.md` mirror still describes jose/`BETTER_AUTH_URL` issuer. Sync wording with RS1. | `ARCHITECTURE.md` | `docs(client): sync architecture jwt description` |

## Execution log

- 2026-12-24: workflow created from the requirements audit. Live-verified PASS already:
  commits (client 72 / server 75, ≥25/≥17 even excluding docs), `GET /api/home` returns
  featured 6 / trending 6 / recent 6 / creators 2 / latestReviews 4, explore sort+pagination
  work live, health/JWKS/login 200. Email stays locked in profiles by design (Better Auth
  owns credentials; mirror email would desync) — update "permitted fields" only.
- 2026-12-24 (executed same session): RS1 `660c088`, RS2 `3de77bc`, RS3 `a773d35`,
  RS4 `97ae4c1`, RS5 `0cd90eb`, RS6 `7e27313`, RS7 `339ae13`; client RC17 `efec22c`,
  RC1 `66b11e8`, RC2 `3ce783d`, RC3 `d72fd10`, RC4 `7e888b3`, RC5 `27eee86`, RC6 `97e6b69`,
  RC7 `0680cbf`, RC8 `6726ac4`, RC9 `c10769c`, RC10 `2c78543`, RC11 `e1bc2a7`,
  RC12 `2c37c2b`, RC13 `80a8965`, RC14 `fceb8b5`, RC15 `b77677a`, RC16 `1ca6355`.
  All steps verified before committing (server tsc/build/tests, client typecheck/lint).
  NOT pushed and NOT deployed — owner action: push + CLI deploy both projects, then re-smoke
  login flow (RC1 sign-up policy) once.

- If a step looks unticked, trust `git log --oneline` in each repo first: every step's commit
  message is unique.
