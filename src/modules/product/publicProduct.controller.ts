import type { RequestHandler } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";

import { Review } from "../review/review.model";
import { User } from "../user/user.model";
import { ApiError } from "../../utils/ApiError";
import { Product, type IProduct } from "./product.model";

interface SellerSummary {
  id: string;
  name: string;
  image: string | null;
}

/**
 * Public product shape: everything a buyer may see. Deliberately omits
 * `storageKey` (private Blob pathname) and `rejectionReason` (moderation
 * internals) that the seller DTO exposes to its owner/admins.
 */
/** Sync single-product mapper (B6 extraction): pure + unit-testable. */
export function toPublicProductResponse(product: IProduct, seller: SellerSummary | null) {
  return {
    id: String(product._id),
    name: product.name,
    description: product.description,
    shortDescription: product.shortDescription ?? null,
    images: product.images,
    status: product.status,
    sellerId: String(product.sellerId),
    seller,
    categoryId: String(product.categoryId),
    price: product.price,
    discountPrice: product.discountPrice ?? null,
    tags: product.tags,
    fileType: product.fileType,
    fileSize: product.fileSize,
    totalSales: product.totalSales,
    avgRating: product.avgRating,
    ratingCount: product.ratingCount,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

export async function toPublicProductResponses(products: IProduct[]) {
  const sellerIds = [...new Set(products.map((p) => String(p.sellerId)))];
  const sellers = sellerIds.length
    ? await User.find({ _id: { $in: sellerIds } }).select("name image").lean()
    : [];
  const sellerById = new Map<string, SellerSummary>(
    sellers.map((s) => [
      String(s._id),
      { id: String(s._id), name: s.name, image: s.image ?? null },
    ]),
  );

  return products.map((product) =>
    toPublicProductResponse(product, sellerById.get(String(product.sellerId)) ?? null),
  );
}

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid query parameters";
  const field = issue.path.join(".");
  return field ? `Invalid ${field}: ${issue.message}` : issue.message;
}

const publicListQuerySchema = z
  .object({
    search: z.string().trim().min(1).max(100).optional(),
    categoryId: z.string().trim().optional(),
    category: z.string().trim().optional(),
    sellerId: z.string().trim().optional(),
    minPrice: z.coerce
      .number({ message: "minPrice must be a number" })
      .finite()
      .min(0)
      .optional(),
    maxPrice: z.coerce
      .number({ message: "maxPrice must be a number" })
      .finite()
      .min(0)
      .optional(),
    rating: z.coerce
      .number({ message: "rating must be a number" })
      .min(0)
      .max(5)
      .optional(),
    fileType: z.string().trim().min(1).max(50).optional(),
    sort: z
      .enum(["price-asc", "price-desc", "recent", "best-selling"])
      .default("recent"),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine(
    (data) =>
      data.minPrice === undefined ||
      data.maxPrice === undefined ||
      data.minPrice <= data.maxPrice,
    { path: ["minPrice"], message: "minPrice must be less than or equal to maxPrice" },
  );

const SORTS = {
  "price-asc": { price: 1, createdAt: -1 },
  "price-desc": { price: -1, createdAt: -1 },
  recent: { createdAt: -1 },
  "best-selling": { totalSales: -1, avgRating: -1, createdAt: -1 },
} as const;

/**
 * Public discovery: approved products only, with text search
 * (name/description/tags via the S5 text index), filters, sort and
 * pagination — all combinable in one request.
 */
export const listPublicProducts: RequestHandler = async (req, res) => {
  const parsed = publicListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const data = parsed.data;
  const categoryId = data.categoryId ?? data.category;
  if (categoryId !== undefined && !isValidObjectId(categoryId)) {
    throw new ApiError(400, "Invalid categoryId");
  }
  if (data.sellerId !== undefined && !isValidObjectId(data.sellerId)) {
    throw new ApiError(400, "Invalid sellerId");
  }

  const filter: Record<string, unknown> = { status: "approved" };
  if (data.search) filter.$text = { $search: data.search };
  if (categoryId) filter.categoryId = categoryId;
  if (data.sellerId) filter.sellerId = data.sellerId;
  if (data.minPrice !== undefined || data.maxPrice !== undefined) {
    filter.price = {
      ...(data.minPrice !== undefined ? { $gte: data.minPrice } : {}),
      ...(data.maxPrice !== undefined ? { $lte: data.maxPrice } : {}),
    };
  }
  if (data.rating !== undefined) filter.avgRating = { $gte: data.rating };
  if (data.fileType) filter.fileType = data.fileType.toLowerCase();

  const total = await Product.countDocuments(filter);
  const products = await Product.find(filter)
    .sort(SORTS[data.sort])
    .skip((data.page - 1) * data.pageSize)
    .limit(data.pageSize)
    .lean<IProduct[]>();

  res.status(200).json({
    success: true,
    message: "Products fetched",
    data: {
      data: await toPublicProductResponses(products),
      total,
      totalCount: total,
      page: data.page,
      pageSize: data.pageSize,
      totalPages: Math.max(1, Math.ceil(total / data.pageSize)),
    },
  });
};

/** Public detail: approved products only (everything else reads as 404). */
export const getPublicProduct: RequestHandler = async (req, res) => {
  const raw = req.params.id;
  const id = Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
  if (!isValidObjectId(id)) {
    throw new ApiError(404, "Product not found");
  }
  const product = await Product.findOne({ _id: id, status: "approved" }).lean<IProduct>();
  if (!product) {
    throw new ApiError(404, "Product not found");
  }
  const [response] = await toPublicProductResponses([product]);
  res.status(200).json({
    success: true,
    message: "Product fetched",
    data: response,
  });
};

const homeQuerySchema = z.object({
  creatorsLimit: z.coerce.number().int().min(1).max(24).default(6),
});

/**
 * Home feeds in one call: featured (top-rated, limit 6), trending
 * (top totalSales, limit 6), recent (newest, limit 6), top creators
 * (approved-product count aggregation), and the latest 4 reviews on
 * approved products.
 */
export const getHomeFeeds: RequestHandler = async (req, res) => {
  const parsed = homeQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { creatorsLimit } = parsed.data;

  const [featuredDocs, trendingDocs, recentDocs, creatorAgg, reviewAgg] =
    await Promise.all([
      Product.find({ status: "approved" })
        .sort({ avgRating: -1, totalSales: -1, createdAt: -1 })
        .limit(6)
        .lean<IProduct[]>(),
      Product.find({ status: "approved" })
        .sort({ totalSales: -1, avgRating: -1, createdAt: -1 })
        .limit(6)
        .lean<IProduct[]>(),
      Product.find({ status: "approved" })
        .sort({ createdAt: -1 })
        .limit(6)
        .lean<IProduct[]>(),
      Product.aggregate([
        { $match: { status: "approved" } },
        {
          $group: {
            _id: "$sellerId",
            productCount: { $sum: 1 },
            totalSales: { $sum: "$totalSales" },
          },
        },
        { $sort: { productCount: -1, totalSales: -1 } },
        { $limit: creatorsLimit },
        {
          $lookup: {
            from: "user",
            localField: "_id",
            foreignField: "_id",
            as: "seller",
          },
        },
        { $unwind: "$seller" },
      ]),
      Review.aggregate([
        { $sort: { createdAt: -1 } },
        // Same convention as every other public review query: a review
        // soft-removed by an admin is never shown publicly.
        { $match: { removedAt: { $exists: false } } },
        {
          $lookup: {
            from: "products",
            localField: "productId",
            foreignField: "_id",
            as: "product",
          },
        },
        { $unwind: "$product" },
        { $match: { "product.status": "approved" } },
        { $limit: 4 },
        {
          $lookup: {
            from: "user",
            localField: "buyerId",
            foreignField: "_id",
            as: "buyer",
          },
        },
        { $unwind: { path: "$buyer", preserveNullAndEmptyArrays: true } },
      ]),
    ]);

  const [featured, trending, recent] = await Promise.all([
    toPublicProductResponses(featuredDocs),
    toPublicProductResponses(trendingDocs),
    toPublicProductResponses(recentDocs),
  ]);

  interface CreatorAggRow {
    _id: { toString(): string };
    productCount: number;
    totalSales: number;
    seller: { _id: { toString(): string }; name: string; image?: string | null };
  }
  const creators = (creatorAgg as CreatorAggRow[]).map((row) => ({
    id: String(row.seller._id),
    name: row.seller.name,
    image: row.seller.image ?? null,
    productCount: row.productCount,
    totalSales: row.totalSales,
  }));

  interface ReviewAggRow {
    _id: { toString(): string };
    buyerId: { toString(): string };
    productId: { toString(): string };
    rating: number;
    comment: string;
    createdAt: Date;
    updatedAt: Date;
    product: { _id: { toString(): string }; name: string };
    buyer?: { _id: { toString(): string }; name: string; image?: string | null };
  }
  const latestReviews = (reviewAgg as ReviewAggRow[]).map((row) => ({
    id: String(row._id),
    buyerId: String(row.buyerId),
    buyer: row.buyer
      ? { id: String(row.buyer._id), name: row.buyer.name, image: row.buyer.image ?? null }
      : null,
    productId: String(row.productId),
    product: { id: String(row.product._id), name: row.product.name },
    rating: row.rating,
    comment: row.comment,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }));

  res.status(200).json({
    success: true,
    message: "Home feeds fetched",
    data: { featured, trending, recent, creators, latestReviews },
  });
};
