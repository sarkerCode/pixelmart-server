import type { RequestHandler } from "express";
import { isValidObjectId } from "mongoose";
import Stripe from "stripe";
import { z } from "zod";

import { env } from "../../config";
import { assertOwner, getAuthUserId } from "../../middleware/auth";
import { ApiError } from "../../utils/ApiError";
import { Order, type IOrder } from "../order/order.model";
import { Payment, type IPayment } from "./payment.model";
import { Product } from "../product/product.model";
import { User } from "../user/user.model";

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request body";
  const field = issue.path.join(".");
  return field ? `Invalid ${field}: ${issue.message}` : issue.message;
}

const createSessionSchema = z.object({
  orderId: z.string().trim().min(1, "orderId is required"),
});

function getStripe(): Stripe {
  if (!env.stripeSecretKey) {
    throw new ApiError(500, "Payments are not configured");
  }
  return new Stripe(env.stripeSecretKey);
}

function clientOrigin(): string {
  const raw = env.clientUrl ?? env.betterAuthUrl;
  if (!raw) {
    throw new ApiError(500, "Payments are not configured");
  }
  try {
    return new URL(raw).origin;
  } catch {
    throw new ApiError(500, "Payments are not configured");
  }
}

async function findOrderOrThrow(id: string): Promise<IOrder> {
  if (!isValidObjectId(id)) {
    throw new ApiError(404, "Order not found");
  }
  const order = await Order.findById(id).lean<IOrder>();
  if (!order) {
    throw new ApiError(404, "Order not found");
  }
  return order;
}

/**
 * Creates a Stripe Checkout Session for the buyer's own pending order,
 * priced from the server-side order snapshot (never client input). The
 * session id is stored as a pending Payment record (unique
 * transactionId) so the webhook can be applied idempotently. The client
 * redirects to the returned hosted-checkout URL (C15).
 */
export const createCheckoutSession: RequestHandler = async (req, res) => {
  const parsed = createSessionSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const stripe = getStripe();
  const origin = clientOrigin();

  const order = await findOrderOrThrow(parsed.data.orderId);
  assertOwner(order.buyerId, getAuthUserId(req));
  if (order.paymentStatus === "paid") {
    throw new ApiError(409, "Order is already paid");
  }

  const productIds = order.items.map((item) => item.productId);
  const products = await Product.find({ _id: { $in: productIds } })
    .select("name")
    .lean();
  const nameById = new Map(products.map((p) => [String(p._id), p.name]));

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: order.items.map((item) => ({
      quantity: item.quantity,
      price_data: {
        currency: "usd",
        unit_amount: Math.round(item.price * 100),
        product_data: {
          name: nameById.get(String(item.productId)) ?? "Digital product",
        },
      },
    })),
    client_reference_id: String(order._id),
    metadata: {
      orderId: String(order._id),
      buyerId: String(order.buyerId),
    },
    success_url: `${origin}/checkout/success?orderId=${String(order._id)}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/checkout/cancelled?orderId=${String(order._id)}`,
  });

  if (!session.url) {
    throw new ApiError(502, "Could not create a checkout session");
  }

  await Payment.create({
    orderId: order._id,
    transactionId: session.id,
    gateway: "stripe",
    amount: order.total,
    status: "pending",
  });

  res.status(201).json({
    success: true,
    message: "Checkout session created",
    data: {
      orderId: String(order._id),
      sessionId: session.id,
      url: session.url,
    },
  });
};

const adminPaymentsQuerySchema = z.object({
  search: z.string().trim().min(1).max(100).optional(),
  status: z.enum(["pending", "paid", "failed"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * Admin payments list (C29): search by transaction id, filter by status.
 * Safe fields only (id/transaction/amount/status/timestamps + a minimal
 * order summary) — never keys, signatures, or session internals.
 */
export const listAdminPayments: RequestHandler = async (req, res) => {
  const parsed = adminPaymentsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { search, status, page, pageSize } = parsed.data;

  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
  if (search) {
    filter.transactionId = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  }

  const total = await Payment.countDocuments(filter);
  const payments = await Payment.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean<IPayment[]>();

  const orderIds = payments.map((p) => p.orderId);
  const orders = orderIds.length
    ? await Order.find({ _id: { $in: orderIds } })
        .select("buyerId total paymentStatus orderStatus")
        .lean()
    : [];
  const buyerIds = [...new Set(orders.map((o) => String(o.buyerId)))];
  const buyers = buyerIds.length
    ? await User.find({ _id: { $in: buyerIds } }).select("name email").lean()
    : [];
  const buyerById = new Map(
    buyers.map((b) => [
      String(b._id),
      { id: String(b._id), name: b.name, email: b.email },
    ]),
  );
  const orderById = new Map(
    orders.map((o) => [
      String(o._id),
      {
        id: String(o._id),
        buyerId: String(o.buyerId),
        buyer: buyerById.get(String(o.buyerId)) ?? null,
        total: o.total,
        paymentStatus: o.paymentStatus,
        orderStatus: o.orderStatus,
      },
    ]),
  );

  res.status(200).json({
    success: true,
    message: "Payments fetched",
    data: {
      payments: payments.map((payment) => ({
        id: String(payment._id),
        orderId: String(payment.orderId),
        transactionId: payment.transactionId,
        gateway: payment.gateway,
        amount: payment.amount,
        status: payment.status,
        validatedAt: payment.validatedAt ?? null,
        createdAt: payment.createdAt,
        order: orderById.get(String(payment.orderId)) ?? null,
      })),
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    },
  });
};

/**
 * Stripe webhook (raw body — mounted before the JSON parser in app.ts).
 * Verifies the signature, then on `checkout.session.completed` (and its
 * async-payment twin) marks the payment paid, the order paid/completed,
 * and increments each product's totalSales — exactly once: the whole
 * transition runs in a transaction guarded by paymentStatus, and the
 * Payment record is keyed by the unique session id. Duplicate deliveries
 * are acknowledged with 200 and change nothing. A browser redirect back
 * to the client is NEVER treated as proof of payment.
 */
export const handleStripeWebhook: RequestHandler = async (req, res) => {
  if (!env.stripeWebhookSecret) {
    throw new ApiError(500, "Payments are not configured");
  }
  const stripe = getStripe();

  const signature = req.header("stripe-signature");
  if (!signature) {
    throw new ApiError(400, "Missing Stripe signature");
  }
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from("");
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, env.stripeWebhookSecret);
  } catch {
    throw new ApiError(400, "Invalid Stripe webhook signature");
  }

  const HANDLED = new Set([
    "checkout.session.completed",
    "checkout.session.async_payment_succeeded",
  ]);
  if (!HANDLED.has(event.type)) {
    res.status(200).json({ success: true, received: true, ignored: true });
    return;
  }

  const sessionObject = event.data.object as Stripe.Checkout.Session;
  const orderId =
    sessionObject.metadata?.orderId ?? sessionObject.client_reference_id ?? "";
  if (!orderId || !isValidObjectId(orderId)) {
    res.status(200).json({ success: true, received: true, ignored: true });
    return;
  }

  let alreadyProcessed = false;
  const dbSession = await Order.startSession();
  try {
    await dbSession.withTransaction(async () => {
      const order = await Order.findById(orderId).session(dbSession);
      if (!order) {
        alreadyProcessed = true; // unknown order: acknowledge, change nothing
        return;
      }
      if (order.paymentStatus === "paid") {
        alreadyProcessed = true;
        return;
      }

      // Delayed-notification payment methods complete Checkout while the
      // session is still unpaid; Stripe then sends
      // checkout.session.async_payment_succeeded once the money arrives.
      // Only a paid session may release the order or its downloads.
      if (sessionObject.payment_status !== "paid") {
        alreadyProcessed = true;
        return;
      }
      // Never trust the event alone: the captured amount must match the
      // server-side order snapshot exactly, in the expected currency.
      if (
        sessionObject.amount_total !== Math.round(order.total * 100) ||
        (sessionObject.currency ?? "").toLowerCase() !== "usd"
      ) {
        console.error(
          `Stripe session ${sessionObject.id} mismatch: expected ${Math.round(order.total * 100)} usd, got ${sessionObject.amount_total} ${sessionObject.currency}`,
        );
        alreadyProcessed = true;
        return;
      }

      const now = new Date();
      await Payment.findOneAndUpdate(
        { transactionId: sessionObject.id },
        {
          $set: {
            orderId: order._id,
            gateway: "stripe",
            amount: order.total,
            status: "paid",
            validatedAt: now,
          },
          $setOnInsert: { transactionId: sessionObject.id },
        },
        { upsert: true, returnDocument: "after", session: dbSession, runValidators: true },
      );

      order.paymentStatus = "paid";
      order.orderStatus = "completed";
      order.paidAt = now;
      await order.save({ session: dbSession });

      for (const item of order.items) {
        await Product.updateOne(
          { _id: item.productId },
          { $inc: { totalSales: item.quantity } },
          { session: dbSession },
        );
      }
    });
  } finally {
    await dbSession.endSession();
  }

  res.status(200).json({
    success: true,
    received: true,
    ...(alreadyProcessed ? { alreadyProcessed: true } : {}),
  });
};
