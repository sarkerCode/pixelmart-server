import type { Request, RequestHandler } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";

import { assertOwner, getAuthUserId } from "../../middleware/auth";
import { ApiError } from "../../utils/ApiError";
import { Payment } from "../payment/payment.model";
import { Product, type IProduct } from "../product/product.model";
import { User } from "../user/user.model";
import { Order, type IOrder } from "./order.model";

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request body";
  const field = issue.path.join(".");
  return field ? `Invalid ${field}: ${issue.message}` : issue.message;
}

const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1, "productId is required"),
        quantity: z.number().int().min(1).max(99).default(1),
      }),
    )
    .min(1, "At least one item is required")
    .max(50, "Too many items"),
});

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

function paramId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
}

/** Effective unit price: a valid discountPrice (< price) wins, else price. */
function effectivePriceCents(product: IProduct): number {
  const effective =
    product.discountPrice != null && product.discountPrice < product.price
      ? product.discountPrice
      : product.price;
  return Math.round(effective * 100);
}

interface OrderItemSummary {
  id: string;
  name: string;
  image: string | null;
  fileType: string;
}

export async function toOrderResponses(orders: IOrder[]) {
  const productIds = [
    ...new Set(orders.flatMap((o) => o.items.map((i) => String(i.productId)))),
  ];
  const products = productIds.length
    ? await Product.find({ _id: { $in: productIds } })
        .select("name images fileType")
        .lean()
    : [];
  const productById = new Map<string, OrderItemSummary>(
    products.map((p) => [
      String(p._id),
      {
        id: String(p._id),
        name: p.name,
        image: p.images[0] ?? null,
        fileType: p.fileType,
      },
    ]),
  );

  // Latest paid transaction per order (C19 detail dialog): resolved in one
  // query for the whole page; pending attempts are not exposed.
  const orderIds = orders.map((o) => o._id);
  const paidPayments = orderIds.length
    ? await Payment.find({ orderId: { $in: orderIds }, status: "paid" })
        .select("orderId transactionId validatedAt")
        .sort({ validatedAt: -1 })
        .lean()
    : [];
  const transactionByOrder = new Map<string, string>();
  for (const payment of paidPayments) {
    const key = String(payment.orderId);
    if (!transactionByOrder.has(key)) transactionByOrder.set(key, payment.transactionId);
  }

  return orders.map((order) => ({
    id: String(order._id),
    buyerId: String(order.buyerId),
    items: order.items.map((item) => ({
      productId: String(item.productId),
      sellerId: String(item.sellerId),
      price: item.price,
      quantity: item.quantity,
      product: productById.get(String(item.productId)) ?? null,
    })),
    subtotal: order.subtotal,
    discount: order.discount,
    total: order.total,
    paymentStatus: order.paymentStatus,
    orderStatus: order.orderStatus,
    paidAt: order.paidAt ?? null,
    transactionId: transactionByOrder.get(String(order._id)) ?? null,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  }));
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
 * Creates an order from cart items. Prices are ALWAYS recomputed from the
 * DB (client-sent price fields are stripped by the schema): subtotal uses
 * the list price, discount is the summed discountPrice savings, total is
 * the effective amount. Items are snapshotted with sellerId + effective
 * unit price. Unapproved/missing products and own products are rejected.
 * Duplicate productIds are merged by summing quantities.
 */
export const createOrder: RequestHandler = async (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const buyerId = getAuthUserId(req);

  const quantityByProduct = new Map<string, number>();
  for (const item of parsed.data.items) {
    if (!isValidObjectId(item.productId)) {
      throw new ApiError(400, `Invalid productId: ${item.productId}`);
    }
    const merged = (quantityByProduct.get(item.productId) ?? 0) + item.quantity;
    if (merged > 99) {
      throw new ApiError(400, "Quantity is too large");
    }
    quantityByProduct.set(item.productId, merged);
  }

  const productIds = [...quantityByProduct.keys()];
  const products = await Product.find({ _id: { $in: productIds } }).lean<IProduct[]>();
  const productById = new Map(products.map((p) => [String(p._id), p]));

  const items: IOrder["items"] = [];
  let subtotalCents = 0;
  let discountCents = 0;
  let totalCents = 0;

  for (const productId of productIds) {
    const product = productById.get(productId);
    if (!product) {
      throw new ApiError(400, `Product not found: ${productId}`);
    }
    if (String(product.sellerId) === buyerId) {
      throw new ApiError(403, "You cannot purchase your own product");
    }
    if (product.status !== "approved") {
      throw new ApiError(400, `Product is not available for purchase: ${product.name}`);
    }

    const quantity = quantityByProduct.get(productId) ?? 1;
    const priceCents = Math.round(product.price * 100);
    const effectiveCents = effectivePriceCents(product);

    items.push({
      productId: product._id,
      sellerId: product.sellerId,
      price: effectiveCents / 100,
      quantity,
    });
    subtotalCents += priceCents * quantity;
    discountCents += (priceCents - effectiveCents) * quantity;
    totalCents += effectiveCents * quantity;
  }

  const order = await Order.create({
    buyerId,
    items,
    subtotal: subtotalCents / 100,
    discount: discountCents / 100,
    total: totalCents / 100,
  });

  const [data] = await toOrderResponses([order.toObject() as IOrder]);
  res.status(201).json({
    success: true,
    message: "Order created",
    data,
  });
};

/** The buyer's own orders, newest first (paginated). */
export const listMyOrders: RequestHandler = async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { page, pageSize } = parsed.data;
  const buyerId = getAuthUserId(req);

  const total = await Order.countDocuments({ buyerId });
  const orders = await Order.find({ buyerId })
    .sort({ createdAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean<IOrder[]>();

  res.status(200).json({
    success: true,
    message: "Orders fetched",
    data: {
      orders: await toOrderResponses(orders),
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    },
  });
};

/** One of the buyer's own orders; another buyer's order reads as 403. */
export const getMyOrder: RequestHandler = async (req, res) => {
  const order = await findOrderOrThrow(paramId(req));
  assertOwner(order.buyerId, getAuthUserId(req));
  const [data] = await toOrderResponses([order]);
  res.status(200).json({
    success: true,
    message: "Order fetched",
    data,
  });
};

interface BuyerSummary {
  id: string;
  name: string;
  email: string;
}

async function buyerSummaries(buyerIds: string[]): Promise<Map<string, BuyerSummary>> {
  if (buyerIds.length === 0) return new Map();
  const buyers = await User.find({ _id: { $in: buyerIds } }).select("name email").lean();
  return new Map(
    buyers.map((b) => [String(b._id), { id: String(b._id), name: b.name, email: b.email }]),
  );
}

const adminListQuerySchema = z.object({
  search: z.string().trim().min(1).max(100).optional(),
  status: z
    .enum(["pending", "paid", "failed", "completed", "cancelled"])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * Admin order list (C28): search by order id or buyer email/name, filter by
 * payment (pending/paid/failed) or order (completed/cancelled) status.
 * Read-only by design — there is no endpoint to mark an order paid; only
 * the Stripe webhook may do that.
 */
export const listAdminOrders: RequestHandler = async (req, res) => {
  const parsed = adminListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { search, status, page, pageSize } = parsed.data;

  const filter: Record<string, unknown> = {};
  if (status) {
    if (status === "pending" || status === "paid" || status === "failed") {
      filter.paymentStatus = status;
    } else {
      filter.orderStatus = status;
    }
  }
  if (search) {
    if (isValidObjectId(search)) {
      filter._id = search;
    } else {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const users = await User.find({ $or: [{ email: rx }, { name: rx }] })
        .select("_id")
        .limit(200)
        .lean();
      filter.buyerId = { $in: users.map((u) => u._id) };
    }
  }

  const total = await Order.countDocuments(filter);
  const orders = await Order.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean<IOrder[]>();

  const responses = await toOrderResponses(orders);
  const buyerById = await buyerSummaries([...new Set(orders.map((o) => String(o.buyerId)))]);

  res.status(200).json({
    success: true,
    message: "Orders fetched",
    data: {
      orders: responses.map((order) => ({
        ...order,
        buyer: buyerById.get(order.buyerId) ?? null,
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

/** Admin order detail (C28): any order with its buyer summary. */
export const getAdminOrder: RequestHandler = async (req, res) => {
  const order = await findOrderOrThrow(paramId(req));
  const [data] = await toOrderResponses([order]);
  const buyerById = await buyerSummaries([String(order.buyerId)]);
  res.status(200).json({
    success: true,
    message: "Order fetched",
    data: { ...data, buyer: buyerById.get(String(order.buyerId)) ?? null },
  });
};
