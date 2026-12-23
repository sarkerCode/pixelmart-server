# PixelMart bug-fix workflow (created 2026-12-23)

Queue from the 2026-12-23 code review. **Any agent can continue**: open this file, take the
first `[ ]` step, do exactly that one step, verify, commit, tick it. One step = one commit.

## Rules for every step

1. Session start per the repo's `AGENTS.md` (read master plan/status/env **names**; `git log -5`
   + `git status` in both repos).
2. Never read/print/edit `.env*` values. Never deploy unless the owner explicitly asks in that
   session (this queue is local code fixes only).
3. Change only the files listed for the step (plus a test when the step says so). Keep the
   surrounding style; no unrelated refactors.
4. Verify **before** committing:
   - `pixelmart-server`: `npx tsc --noEmit && npm run build && npm test`
   - `pixelmart-client`: `npm run typecheck && npm run lint`
5. Commit in the step's repo with the exact message in the table (conventional commits).
   Tick the step here (`[x]`) and add a line to `PROJECT_STATUS.md` at session end.
6. If a step fails twice, mark it `[!]` with the error text and move to the next step.

Legend: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked

## Server queue (`pixelmart-server`)

| ID | Status | Sev | What to fix | Files | Commit message |
|----|--------|-----|-------------|-------|----------------|
| S1 | [x] | High | Stripe webhook fulfills without checking `payment_status`/amount. Require `session.payment_status === "paid"` and `amount_total === Math.round(order.total*100)` + `currency === "usd"` before marking paid; unpaid `checkout.session.completed` only acks (async success arrives later). | `src/modules/payment/payment.controller.ts` | `fix(server): only fulfill paid stripe checkout sessions` |
| S2 | [ ] | Med | Duplicate Checkout Sessions per order → double charge unrecorded. Reuse an open session for the order (or Stripe idempotency key); mark the old pending `Payment` failed when creating a new one. | `src/modules/payment/payment.controller.ts` | `fix(server): dedupe stripe checkout sessions per order` |
| S3 | [ ] | Med | Admin hard delete destroys paid downloads. Refuse when the product has sales / paid orders (archive instead); delete the Blob only when no other product shares the key. | `src/modules/product/adminProduct.controller.ts` | `fix(server): protect sold products from hard delete` |
| S4 | [ ] | Med | `verifyBuyer` exact role locks promoted users out of their own orders/downloads/reviews. Use `verifyToken` + ownership scoping for own resources; keep role gates only for role-specific features. | `src/modules/order/order.routes.ts`, `src/modules/download/download.routes.ts`, `src/modules/review/review.routes.ts`, `src/modules/stats/stats.routes.ts`, `src/modules/payment/payment.routes.ts` | `fix(server): scope buyer routes by ownership not role` |
| S5 | [x] | Med | Home feed shows admin-removed reviews. Add `{ removedAt: null }` match to the `latestReviews` aggregation (match how other review queries filter). | `src/modules/product/publicProduct.controller.ts` | `fix(server): hide removed reviews from home feed` |
| S6 | [x] | Med | Buyer can delete an admin-removed review and re-review. Return 403 when `review.removedAt` is set. | `src/modules/review/review.controller.ts` | `fix(server): block deleting admin-removed reviews` |
| S7 | [x] | Low | `$set: { rejectionReason: undefined }` is stripped by Mongoose, so old rejection text survives resubmission. Use `$unset: { rejectionReason: 1 }`. | `src/modules/product/product.controller.ts` | `fix(server): clear rejection reason on resubmission` |
| S8 | [x] | Low | `data.discountPrice ?? existing.discountPrice` treats explicit `null` (clear discount) as unchanged. Check `!== undefined`. | `src/modules/product/product.controller.ts` | `fix(server): honor explicit null discount price` |
| S9 | [ ] | Low | Blob-token passthrough body `payload.pathname` is dereferenced without validation → 500. Zod-validate before use. | `src/modules/upload/upload.controller.ts` | `fix(server): validate blob token payload` |
| S10 | [ ] | Low | Last-active-admin guard is count-then-update (TOCTOU). Make the check + write atomic (transaction / conditional update). | `src/modules/user/user.controller.ts` | `fix(server): make last-admin guard atomic` |
| S11 | [ ] | Low | Duplicate pending seller applications under concurrency. Add partial unique index `{userId:1}` where `status:"pending"`, map duplicate key to 409. | `src/modules/sellerApplication/sellerApplication.model.ts`, `.controller.ts` | `fix(server): enforce one pending seller application` |
| S12 | [ ] | Low | Rating recompute aggregate+write races. Recompute atomically (transaction or per-product serialization). | `src/modules/review/review.controller.ts` | `fix(server): recompute product rating atomically` |
| S13 | [ ] | Low | Product image URLs accept `javascript:`/`data:` (zod `.url()`). Require `^https?://` like the user profile validator. | `src/modules/product/product.controller.ts` | `fix(server): restrict product image urls to http(s)` |
| S14 | [ ] | Low | Body-parser errors other than JSON/413 (415 charset, 400 aborted) become 500. Honor `err.status`/`statusCode`. | `src/middleware/errorHandler.ts` | `fix(server): map body parser errors to 4xx` |
| S15 | [ ] | Low | Zero/sub-minimum totals reach Stripe → 500 + stuck order. Reject `total <= 0` (or below Stripe minimum) before creating a session. | `src/modules/payment/payment.controller.ts` | `fix(server): reject non-payable order totals` |
| S16 | [ ] | Low | Admin category distribution `$lookup` materializes every product just to `$size`. Use a `$lookup` pipeline with `$count` (or `$group`). | `src/modules/stats/stats.controller.ts` | `fix(server): count category products efficiently` |

## Client queue (`pixelmart-client`)

| ID | Status | Sev | What to fix | Files | Commit message |
|----|--------|-----|-------------|-------|----------------|
| C1 | [x] | Med | `next/image` only allows `i.ibb.co`; Google OAuth avatars are `lh3.googleusercontent.com` → runtime error / 400. Add the host to `images.remotePatterns`. | `next.config.ts` | `fix(client): allow google avatar host in next image` |
| C2 | [x] | Med | `returnTo` open-redirect: control chars survive decoding (`/%09/evil.com` → `/\t/evil.com`). Reject `/[\u0000-\u001f\u007f]/` after decode. | `components/auth/login-form.tsx` | `fix(client): harden returnTo sanitization` |
| C3 | [ ] | Med | Wrong-role users are stranded on `/unauthorized` after a role change. Redirect to their own dashboard (or render a link) with a loop guard; header link should not use the stale session role. | `components/auth/role-guard.tsx`, `components/layout/public-header.tsx` | `fix(client): route wrong-role users to their dashboard` |
| C4 | [ ] | Med | Paginator hidden when a page becomes empty; `page` never clamped to `totalPages`. Render controls when `totalPages > 1` and clamp after refetch. | `components/dashboard/admin-products.tsx`, `seller-products.tsx`, `admin-seller-applications.tsx`, `components/dashboard/buyer-reviews.tsx`, `components/reviews/product-reviews.tsx` | `fix(client): keep pagination controls on empty pages` |
| C5 | [ ] | Med | Created-but-unpaid order is unrecoverable after leaving checkout (cart cleared, retry state lost). Persist the pending order id and add a "complete payment" action in purchases. | `components/cart/checkout-page.tsx`, `components/dashboard/buyer-purchases.tsx` | `fix(client): let buyers resume pending payments` |
| C6 | [ ] | Low | `getAuthToken` hits `/api/auth/token` for every API call (incl. public ones). Cache token + in-flight promise briefly. | `lib/api.ts` | `fix(client): cache auth token per burst` |
| C7 | [ ] | Low | Object URL revoked immediately after `click()` can cancel downloads. Revoke after a timeout. | `lib/api.ts` | `fix(client): delay object url revocation` |
| C8 | [ ] | Low | Cart not synced across tabs; `sanitize` doesn't dedupe by product id. Add a `storage` listener + dedupe. | `lib/cart.tsx` | `fix(client): sync cart across tabs` |
| C9 | [ ] | Low | Preview-image limit can be exceeded by two quick selections; object URLs leak. Re-check the limit inside the updater and revoke on unmount. | `components/dashboard/use-preview-images.ts`, `components/dashboard/profile-settings.tsx` | `fix(client): enforce preview limit atomically` |
| C10 | [ ] | Low | Edit-product retry re-uploads images/file. Keep uploaded pathname/urls in state across retries. | `components/dashboard/seller-product-edit.tsx` | `fix(client): keep uploads across edit retries` |
| C11 | [ ] | Low | Payment result polls forever while an order stays pending. Cap the poll count. | `components/cart/payment-result.tsx` | `fix(client): cap payment polling` |
| C12 | [ ] | Low | Untrusted ids interpolated into API paths (`?orderId=../stats/buyer`). `encodeURIComponent` + shape check. | `components/cart/payment-result.tsx`, `components/dashboard/seller-product-edit.tsx` | `fix(client): encode ids in api paths` |
| C13 | [ ] | Low | "My reviews" only scans the first 100 → may offer a duplicate review. Query the review for the current product directly. | `components/reviews/product-reviews.tsx` | `fix(client): fetch current product review directly` |
| C14 | [ ] | Low | Seller review product filter only lists the first 100 products. Paginate or make it searchable. | `components/dashboard/seller-reviews.tsx` | `fix(client): paginate seller review product filter` |
| C15 | [ ] | Low | No query invalidation after adding/editing a product. Invalidate `["seller-products"]`, `["seller-stats"]`, `["products"]` on success. | `components/dashboard/seller-add-product.tsx`, `seller-product-edit.tsx` | `fix(client): invalidate product queries after mutations` |
| C16 | [ ] | Low | Profile refetched + full-page skeleton on every dashboard navigation. Key the cache by user id, keep previous data. | `components/auth/auth-profile-provider.tsx`, `components/auth/dashboard-auth-shell.tsx` | `fix(client): keep profile across dashboard navigation` |
| C17 | [ ] | Low | Seller storefront silently caps at 24 products. Add pagination or a "view all" link. | `app/(public)/sellers/[id]/page.tsx` | `fix(client): paginate seller storefront products` |
| C18 | [ ] | Low | Ambiguous network failure can create a duplicate order. Guard re-entry; persist an attempt/idempotency id. | `components/cart/checkout-page.tsx` | `fix(client): guard checkout submit` |
| C19 | [ ] | Low | Blurring a price input resets to page 1 even when unchanged. No-op when the value is unchanged. | `components/explore/explore-content.tsx` | `fix(client): keep page when price unchanged` |
| C20 | [ ] | Low | Out-of-range `?page=` on explore is a dead end. Clamp to the last page. | `components/explore/explore-content.tsx` | `fix(client): clamp explore page to last page` |
| C21 | [ ] | Low | Google button always rendered, even when the provider is not configured. Hide when unconfigured. | `components/auth/login-form.tsx` | `fix(client): hide google button when unconfigured` |
| C22 | [x] | Low | Mojibake `Ã—` instead of `×`. | `components/cart/checkout-page.tsx` | `fix(client): correct checkout quantity separator` |

## Execution log

- 2026-12-23: workflow file created. Done this session: S1, S5, S6, S7, S8 (server) and C1, C2,
  C22 (client) — one commit each.
- If a step looks unticked, trust `git log --oneline` in each repo first: every step's commit
  message is unique, so a completed step is always visible there.
