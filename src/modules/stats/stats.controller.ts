import type { RequestHandler } from "express";
import { Types } from "mongoose";
import { z } from "zod";

import { getAuthUserId } from "../../middleware/auth";
import { ApiError } from "../../utils/ApiError";
import { Category } from "../category/category.model";
import { toOrderResponses } from "../order/order.controller";
import { Order } from "../order/order.model";
import { Payment } from "../payment/payment.model";
import { Product } from "../product/product.model";
import { Review } from "../review/review.model";
import { User } from "../user/user.model";
import { splitEarnings } from "./earnings";

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid query parameters";
  const field = issue.path.join(".");
  return field ? `Invalid ${field}: ${issue.message}` : issue.message;
}

interface MonthBucket {
  month: string; // YYYY-MM
  label: string; // e.g. "Aug 2026"
}

const labelFormatter = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });

/** The last 6 calendar months (ascending, current month last) for chart series. */
function lastSixMonths(): MonthBucket[] {
  const buckets: MonthBucket[] = [];
  const now = new Date();
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    buckets.push({ month: key, label: labelFormatter.format(d) });
  }
  return buckets;
}

function fillMonths<T extends { month: string }>(
  buckets: MonthBucket[],
  rows: T[],
  make: (bucket: MonthBucket) => T,
): T[] {
  const byMonth = new Map(rows.map((row) => [row.month, row]));
  return buckets.map((bucket) => byMonth.get(bucket.month) ?? make(bucket));
}

/**
 * Buyer dashboard stats (S16, ownership-scoped to the caller): paid-order
 * count, amount spent, distinct downloadable products, live review count,
 * and the 5 most recent paid orders (S13 DTO shape).
 */
export const getBuyerStats: RequestHandler = async (req, res) => {
  const buyerId = new Types.ObjectId(getAuthUserId(req));

  const [orderAgg, downloadableAgg, reviewCount, recentOrders] = await Promise.all([
    Order.aggregate([
      { $match: { buyerId, paymentStatus: "paid" } },
      { $group: { _id: null, purchases: { $sum: 1 }, spent: { $sum: "$total" } } },
    ]),
    Order.aggregate([
      { $match: { buyerId, paymentStatus: "paid" } },
      { $unwind: "$items" },
      { $group: { _id: "$items.productId" } },
      { $count: "count" },
    ]),
    Review.countDocuments({ buyerId, removedAt: { $exists: false } }),
    Order.find({ buyerId, paymentStatus: "paid" })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
  ]);

  const totals = orderAgg[0] as { purchases: number; spent: number } | undefined;
  const recentPurchases = await toOrderResponses(recentOrders);
  // Requirement: recent downloads on the buyer overview. Downloads are
  // unlocked by paid orders, so the latest paid items are the downloadable
  // products (full download flow stays in Purchases detail).
  const recentDownloads = recentPurchases
    .flatMap((order) =>
      order.items.map((item) => ({
        orderId: order.id,
        productId: item.productId,
        productName: item.product?.name ?? null,
        fileType: item.product?.fileType ?? null,
        purchasedAt: order.paidAt ?? order.createdAt,
      })),
    )
    .slice(0, 5);

  res.status(200).json({
    success: true,
    message: "Buyer stats fetched",
    data: {
      purchases: totals?.purchases ?? 0,
      totalSpent: round2(totals?.spent ?? 0),
      downloadableCount: downloadableAgg[0]?.count ?? 0,
      reviewCount,
      recentPurchases,
      recentDownloads,
    },
  });
};

/**
 * Seller dashboard stats (S16, ownership-scoped): product counts by
 * status, sales + gross from PAID order items, 10% commission / 90% net,
 * rating-count-weighted average rating, last-6-months sales/earnings
 * series (zero-filled), and top-5 best sellers by units sold.
 */
export const getSellerStats: RequestHandler = async (req, res) => {
  const sellerId = new Types.ObjectId(getAuthUserId(req));

  const [statusAgg, ratingAgg, salesAgg, monthlyAgg, bestAgg] = await Promise.all([
    Product.aggregate([
      { $match: { sellerId } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Product.aggregate([
      { $match: { sellerId, ratingCount: { $gt: 0 } } },
      {
        $group: {
          _id: null,
          weighted: { $sum: { $multiply: ["$avgRating", "$ratingCount"] } },
          ratings: { $sum: "$ratingCount" },
        },
      },
    ]),
    Order.aggregate([
      { $match: { paymentStatus: "paid" } },
      { $unwind: "$items" },
      { $match: { "items.sellerId": sellerId } },
      {
        $group: {
          _id: null,
          units: { $sum: "$items.quantity" },
          gross: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
        },
      },
    ]),
    Order.aggregate([
      { $match: { paymentStatus: "paid" } },
      { $unwind: "$items" },
      { $match: { "items.sellerId": sellerId } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m",
              date: { $ifNull: ["$paidAt", "$createdAt"] },
            },
          },
          units: { $sum: "$items.quantity" },
          gross: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
        },
      },
    ]),
    Order.aggregate([
      { $match: { paymentStatus: "paid" } },
      { $unwind: "$items" },
      { $match: { "items.sellerId": sellerId } },
      {
        $group: {
          _id: "$items.productId",
          units: { $sum: "$items.quantity" },
          revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
        },
      },
      { $sort: { units: -1, revenue: -1 } },
      { $limit: 5 },
      {
        $lookup: {
          from: "products",
          localField: "_id",
          foreignField: "_id",
          as: "product",
        },
      },
      { $unwind: { path: "$product", preserveNullAndEmptyArrays: true } },
    ]),
  ]);

  const productsByStatus: Record<string, number> = {
    pending: 0,
    approved: 0,
    rejected: 0,
    archived: 0,
    total: 0,
  };
  for (const row of statusAgg as { _id: string; count: number }[]) {
    productsByStatus[row._id] = row.count;
    productsByStatus.total += row.count;
  }

  const ratingRow = ratingAgg[0] as { weighted: number; ratings: number } | undefined;
  const salesRow = salesAgg[0] as { units: number; gross: number } | undefined;
  const grossCents = Math.round((salesRow?.gross ?? 0) * 100);

  const buckets = lastSixMonths();
  const monthly = fillMonths(
    buckets,
    (monthlyAgg as { _id: string; units: number; gross: number }[]).map((row) => ({
      month: row._id,
      label: "",
      units: row.units,
      gross: round2(row.gross),
    })),
    (bucket) => ({ month: bucket.month, label: bucket.label, units: 0, gross: 0 }),
  ).map((row, index) => ({ ...row, label: buckets[index]?.label ?? row.month }));

  const bestSellers = (
    bestAgg as {
      _id: Types.ObjectId;
      units: number;
      revenue: number;
      product?: { name: string; images?: string[] };
    }[]
  ).map((row) => ({
    productId: String(row._id),
    name: row.product?.name ?? "Unknown product",
    image: row.product?.images?.[0] ?? null,
    units: row.units,
    revenue: round2(row.revenue),
  }));

  const earnings = splitEarnings(grossCents);
  res.status(200).json({
    success: true,
    message: "Seller stats fetched",
    data: {
      productsByStatus,
      totalSales: salesRow?.units ?? 0,
      grossEarnings: earnings.gross,
      commission: earnings.commission,
      netEarnings: earnings.net,
      avgRating: ratingRow?.ratings ? round2(ratingRow.weighted / ratingRow.ratings) : 0,
      monthlySales: monthly,
      bestSellers,
    },
  });
}

const sellerSalesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * Seller sales history (C24 companion to S16): one row per paid order
 * line belonging to the seller (newest first, paginated), with the
 * order id/date, product summary, quantity, gross, 10% commission and
 * 90% net. Ownership-scoped by the caller's auth id.
 */
export const getSellerSales: RequestHandler = async (req, res) => {
  const parsed = sellerSalesQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { page, pageSize } = parsed.data;
  const sellerId = new Types.ObjectId(getAuthUserId(req));

  const basePipeline = [
    { $match: { paymentStatus: "paid" } },
    { $unwind: "$items" },
    { $match: { "items.sellerId": sellerId } },
  ] as const;

  const [totalsRow] = await Order.aggregate([
    ...basePipeline,
    {
      $group: {
        _id: null,
        lines: { $sum: 1 },
        units: { $sum: "$items.quantity" },
        gross: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
      },
    },
  ]);

  const rows = await Order.aggregate([
    ...basePipeline,
    { $sort: { createdAt: -1, _id: 1 } },
    { $skip: (page - 1) * pageSize },
    { $limit: pageSize },
    {
      $lookup: {
        from: "products",
        localField: "items.productId",
        foreignField: "_id",
        as: "product",
      },
    },
    { $unwind: { path: "$product", preserveNullAndEmptyArrays: true } },
  ]);

  interface SalesRow {
    _id: Types.ObjectId;
    createdAt: Date;
    paidAt?: Date;
    items: { productId: Types.ObjectId; price: number; quantity: number };
    product?: { name: string; images?: string[] };
  }

  const grossCents = Math.round((totalsRow?.gross ?? 0) * 100);

  const totals = splitEarnings(grossCents);
  res.status(200).json({
    success: true,
    message: "Seller sales fetched",
    data: {
      sales: (rows as SalesRow[]).map((row) => {
        const split = splitEarnings(
          Math.round(row.items.price * 100 * row.items.quantity),
        );
        const gross = split.gross;
        const commission = split.commission;
        return {
          orderId: String(row._id),
          date: row.paidAt ?? row.createdAt,
          productId: String(row.items.productId),
          product: row.product
            ? { name: row.product.name, image: row.product.images?.[0] ?? null }
            : null,
          quantity: row.items.quantity,
          price: row.items.price,
          gross,
          commission,
          net: split.net,
        };
      }),
      totals: {
        lines: totalsRow?.lines ?? 0,
        units: totalsRow?.units ?? 0,
        gross: totals.gross,
        commission: totals.commission,
        net: totals.net,
      },
      pagination: {
        total: totalsRow?.lines ?? 0,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil((totalsRow?.lines ?? 0) / pageSize)),
      },
    },
  });
};

/**
 * Admin dashboard stats (S16): users by role, product totals/pending,
 * order totals, webhook-verified revenue (paid Payments), and zero-filled
 * last-6-months revenue + registration series, plus per-category product
 * distribution (categories with zero products included).
 */
export const getAdminStats: RequestHandler = async (req, res) => {
  const buckets = lastSixMonths();

  const [
    roleAgg,
    productStatusAgg,
    totalProducts,
    totalOrders,
    revenueAgg,
    monthlyRevenueAgg,
    monthlyRegistrationsAgg,
    monthlySalesAgg,
    categoryAgg,
  ] = await Promise.all([
    User.aggregate([
      { $group: { _id: "$role", count: { $sum: 1 } } },
    ]),
    Product.aggregate([
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
    Product.countDocuments({}),
    Order.countDocuments({}),
    Payment.aggregate([
      { $match: { status: "paid" } },
      { $group: { _id: null, revenue: { $sum: "$amount" } } },
    ]),
    Payment.aggregate([
      { $match: { status: "paid" } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m",
              date: { $ifNull: ["$validatedAt", "$createdAt"] },
            },
          },
          revenue: { $sum: "$amount" },
        },
      },
    ]),
    User.aggregate([
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
          count: { $sum: 1 } },
      },
    ]),
    Order.aggregate([
      { $match: { paymentStatus: "paid" } },
      {
        $group: {
          _id: {
            $dateToString: {
              format: "%Y-%m",
              date: { $ifNull: ["$paidAt", "$createdAt"] },
            },
          },
          orders: { $sum: 1 },
          units: { $sum: { $sum: "$items.quantity" } },
        },
      },
    ]),
    Category.aggregate([
      {
        $lookup: {
          from: "products",
          localField: "_id",
          foreignField: "categoryId",
          as: "products",
        },
      },
      {
        $project: {
          _id: 1,
          name: 1,
          isActive: 1,
          productCount: { $size: "$products" },
        },
      },
      { $sort: { productCount: -1, name: 1 } },
    ]),
  ]);

  const usersByRole: Record<string, number> = { buyer: 0, seller: 0, admin: 0, total: 0 };
  for (const row of roleAgg as { _id: string; count: number }[]) {
    if (row._id === "buyer" || row._id === "seller" || row._id === "admin") {
      usersByRole[row._id] = row.count;
    }
    usersByRole.total += row.count;
  }

  const productsByStatus: Record<string, number> = {
    pending: 0,
    approved: 0,
    rejected: 0,
    archived: 0,
  };
  for (const row of productStatusAgg as { _id: string; count: number }[]) {
    productsByStatus[row._id] = row.count;
  }

  const monthlyRevenue = fillMonths(
    buckets,
    (monthlyRevenueAgg as { _id: string; revenue: number }[]).map((row) => ({
      month: row._id,
      label: "",
      revenue: round2(row.revenue),
    })),
    (bucket) => ({ month: bucket.month, label: bucket.label, revenue: 0 }),
  ).map((row, index) => ({ ...row, label: buckets[index]?.label ?? row.month }));

  const monthlyRegistrations = fillMonths(
    buckets,
    (monthlyRegistrationsAgg as { _id: string; count: number }[]).map((row) => ({
      month: row._id,
      label: "",
      count: row.count,
    })),
    (bucket) => ({ month: bucket.month, label: bucket.label, count: 0 }),
  ).map((row, index) => ({ ...row, label: buckets[index]?.label ?? row.month }));

  const monthlySales = fillMonths(
    buckets,
    (monthlySalesAgg as { _id: string; orders: number; units: number }[]).map((row) => ({
      month: row._id,
      label: "",
      orders: row.orders,
      units: row.units,
    })),
    (bucket) => ({ month: bucket.month, label: bucket.label, orders: 0, units: 0 }),
  ).map((row, index) => ({ ...row, label: buckets[index]?.label ?? row.month }));

  res.status(200).json({
    success: true,
    message: "Admin stats fetched",
    data: {
      usersByRole,
      totalProducts,
      pendingProducts: productsByStatus.pending ?? 0,
      productsByStatus,
      totalOrders,
      verifiedRevenue: round2((revenueAgg[0] as { revenue: number } | undefined)?.revenue ?? 0),
      monthlyRevenue,
      monthlySales,
      monthlyRegistrations,
      categoryDistribution: (
        categoryAgg as { _id: Types.ObjectId; name: string; isActive: boolean; productCount: number }[]
      ).map((row) => ({
        categoryId: String(row._id),
        name: row.name,
        isActive: row.isActive,
        productCount: row.productCount,
      })),
    },
  });
};
