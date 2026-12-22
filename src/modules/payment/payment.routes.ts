import { Router } from "express";

import { verifyBuyer, verifyToken } from "../../middleware/auth";
import {
  createCheckoutSession,
  handleStripeWebhook,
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
