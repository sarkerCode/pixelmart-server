import { Router } from "express";

import { verifyAdmin, verifyBuyer, verifyToken } from "../../middleware/auth";
import {
  createCheckoutSession,
  handleStripeWebhook,
  listAdminPayments,
} from "./payment.controller";

export const paymentRouter = Router();

// Stripe payments (S14). The webhook route relies on the raw-body parser
// mounted for this exact path in app.ts (before express.json()).
paymentRouter.post(
  "/checkout-session",
  verifyToken,
  verifyBuyer,
  createCheckoutSession,
);
paymentRouter.post("/webhook", handleStripeWebhook);

// Admin read-only payments monitor (C29) — safe fields only.
paymentRouter.get("/admin", verifyToken, verifyAdmin, listAdminPayments);
