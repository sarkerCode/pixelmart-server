import type { Request, RequestHandler } from "express";
import { isValidObjectId, Types } from "mongoose";
import { z } from "zod";

import { assertOwner, getAuthUserId } from "../../middleware/auth";
import { ApiError } from "../../utils/ApiError";
import { Order } from "../order/order.model";
import { Product } from "../product/product.model";
import { User } from "../user/user.model";
import { Review, type IReview } from "./review.model";

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request body";
  const field = issue.path.join(".");
  return field ? `Invalid ${field}: ${issue.message}` : issue.message;
}

function paramId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
}

const createReviewSchema = z.object({
  productId: z.string().trim().min(1, "productId is required"),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(1, "Comment is required").max(1000, "Comment is too long"),
});

const updateReviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5).optional(),
    comment: z.string().trim().min(1, "Comment is required").max(1000, "Comment is too long").optional(),
  })
  .refine((data) => data.rating !== undefined || data.comment !== undefined, {
    message: "Nothing to update",
  });

const removeReviewSchema = z.object({
  reason: z.string().trim().min(1, "Reason is required").max(500, "Reason is too long"),
});

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const sellerListQuerySchema = paginationSchema.extend({
  productId: z.string().trim().optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});

const adminListQuerySchema = paginationSchema.extend({
  productId: z.string().trim().optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  search: z.string().trim().min(1).max(100).optional(),
});

interface ReviewBuyerSummary {
  id: string;
  name: string;
  image: string | null;
}

interface ReviewProductSummary {
  id: string;
  name: string;
}

const NOT_REMOVED = { removedAt: { $exists: false } } as const;

async function toReviewResponses(
  reviews: IReview[],
  options: { withProduct?: boolean; withRemoval?: boolean } = {},
) {
  const buyerIds = [...new Set(reviews.map((r) => String(r.buyerId)))];
  const buyers = buyerIds.length
    ? await User.find({ _id: { $in: buyerIds } }).select("name image").lean()
    : [];
  const buyerById = new Map<string, ReviewBuyerSummary>(
    buyers.map((b) => [String(b._id), { id: String(b._id), name: b.name, image: b.image ?? null }]),
  );

  let productById = new Map<string, ReviewProductSummary>();
  if (options.withProduct) {
    const productIds = [...new Set(reviews.map((r) => String(r.productId)))];
    const products = productIds.length
      ? await Product.find({ _id: { $in: productIds } }).select("name").lean()
      : [];
    productById = new Map(products.map((p) => [String(p._id), { id: String(p._id), name: p.name }]));
  }

  return reviews.map((review) => ({
    id: String(review._id),
    buyerId: String(review.buyerId),
    buyer: buyerById.get(String(review.buyerId)) ?? null,
    productId: String(review.productId),
    ...(options.withProduct ? { product: productById.get(String(review.productId)) ?? null } : {}),
    rating: review.rating,
    comment: review.comment,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
    ...(options.withRemoval
      ? {
          removedAt: review.removedAt ?? null,
          removalReason: review.removalReason ?? null,
        }
      : {}),
  }));
}

/** Recomputes a product's avgRating/ratingCount from its live (non-removed) reviews. */
async function recomputeProductRating(productId: string): Promise<void> {
  const [row] = await Review.aggregate([
    { $match: { productId: new Types.ObjectId(productId), ...NOT_REMOVED } },
    { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  await Product.updateOne(
    { _id: productId },
    {
      $set: {
        avgRating: row ? Math.round(row.average * 10) / 10 : 0,
        ratingCount: row ? row.count : 0,
      },
    },
  );
}

async function findReviewOrThrow(id: string): Promise<IReview> {
  if (!isValidObjectId(id)) {
    throw new ApiError(404, "Review not found");
  }
  const review = await Review.findById(id).lean<IReview>();
  if (!review) {
    throw new ApiError(404, "Review not found");
  }
  return review;
}

async function buyerHasPaidFor(buyerId: string, productId: string): Promise<boolean> {
  const paid = await Order.exists({
    buyerId,
    paymentStatus: "paid",
    "items.productId": productId,
  });
  return Boolean(paid);
}

/**
 * Creates a review: buyer-only (route guard), paid-only (a paid order must
 * contain the product), never on your own product, and exactly once per
 * buyer/product (pre-check + unique index). Recomputes the product rating.
 */
export const createReview: RequestHandler = async (req, res) => {
  const parsed = createReviewSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { productId, rating, comment } = parsed.data;
  if (!isValidObjectId(productId)) {
    throw new ApiError(400, "Invalid productId");
  }
  const product = await Product.findById(productId).select("sellerId").lean();
  if (!product) {
    throw new ApiError(404, "Product not found");
  }
  const buyerId = getAuthUserId(req);
  if (String(product.sellerId) === buyerId) {
    throw new ApiError(403, "You cannot review your own product");
  }
  if (!(await buyerHasPaidFor(buyerId, productId))) {
    throw new ApiError(403, "You can only review products you have purchased");
  }
  const existing = await Review.findOne({ buyerId, productId }).lean();
  if (existing) {
    throw new ApiError(409, "You have already reviewed this product");
  }

  let review: IReview;
  try {
    review = (await Review.create({ buyerId, productId, rating, comment })).toObject() as IReview;
  } catch (err) {
    if (err instanceof Error && err.name === "MongoServerError" && (err as { code?: number }).code === 11000) {
      throw new ApiError(409, "You have already reviewed this product");
    }
    throw err;
  }
  await recomputeProductRating(productId);

  const [data] = await toReviewResponses([review], { withProduct: true });
  res.status(201).json({ success: true, message: "Review created", data });
};

/** Public verified list for a product page (newest first, paginated). */
export const listProductReviews: RequestHandler = async (req, res) => {
  const productId = paramId(req);
  if (!isValidObjectId(productId)) {
    throw new ApiError(404, "Product not found");
  }
  const parsed = paginationSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { page, pageSize } = parsed.data;
  const filter = { productId, ...NOT_REMOVED };
  const total = await Review.countDocuments(filter);
  const reviews = await Review.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean<IReview[]>();

  res.status(200).json({
    success: true,
    message: "Reviews fetched",
    data: {
      reviews: await toReviewResponses(reviews),
      pagination: { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    },
  });
};

/** The buyer's own reviews (including admin-removed ones, flagged). */
export const listMyReviews: RequestHandler = async (req, res) => {
  const parsed = paginationSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { page, pageSize } = parsed.data;
  const buyerId = getAuthUserId(req);
  const total = await Review.countDocuments({ buyerId });
  const reviews = await Review.find({ buyerId })
    .sort({ createdAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean<IReview[]>();

  res.status(200).json({
    success: true,
    message: "Reviews fetched",
    data: {
      reviews: await toReviewResponses(reviews, { withProduct: true, withRemoval: true }),
      pagination: { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    },
  });
};

/** Updates the buyer's own review (rating/comment); removed reviews are locked. */
export const updateMyReview: RequestHandler = async (req, res) => {
  const parsed = updateReviewSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const review = await findReviewOrThrow(paramId(req));
  assertOwner(review.buyerId, getAuthUserId(req));
  if (review.removedAt) {
    throw new ApiError(409, "This review was removed and cannot be edited");
  }

  const updated = await Review.findByIdAndUpdate(
    review._id,
    {
      $set: {
        ...(parsed.data.rating !== undefined ? { rating: parsed.data.rating } : {}),
        ...(parsed.data.comment !== undefined ? { comment: parsed.data.comment } : {}),
      },
    },
    { returnDocument: "after", runValidators: true },
  ).lean<IReview>();
  if (!updated) {
    throw new ApiError(404, "Review not found");
  }
  await recomputeProductRating(String(updated.productId));

  const [data] = await toReviewResponses([updated], { withProduct: true });
  res.status(200).json({ success: true, message: "Review updated", data });
};

/** Deletes the buyer's own review (hard delete) and recomputes the rating. */
export const deleteMyReview: RequestHandler = async (req, res) => {
  const review = await findReviewOrThrow(paramId(req));
  assertOwner(review.buyerId, getAuthUserId(req));
  // A moderated review is a moderation record: deleting it would also
  // free the (buyerId, productId) slot and allow a replacement review.
  if (review.removedAt) {
    throw new ApiError(403, "This review was removed by an administrator");
  }
  await Review.deleteOne({ _id: review._id });
  await recomputeProductRating(String(review.productId));
  res.status(200).json({ success: true, message: "Review deleted", data: { id: String(review._id) } });
};

/**
 * Seller read-only list (C25): live reviews on the caller's own products,
 * optionally filtered by one of those products and by rating.
 */
export const listSellerReviews: RequestHandler = async (req, res) => {
  const parsed = sellerListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { page, pageSize, productId, rating } = parsed.data;
  const sellerId = getAuthUserId(req);

  const ownProducts = await Product.find({ sellerId }).select("_id").lean();
  const ownIds = ownProducts.map((p) => p._id);

  let productIds: typeof ownIds = ownIds;
  if (productId !== undefined) {
    if (!isValidObjectId(productId)) {
      throw new ApiError(400, "Invalid productId");
    }
    if (!ownIds.some((id) => String(id) === productId)) {
      throw new ApiError(404, "Product not found");
    }
    productIds = ownIds.filter((id) => String(id) === productId);
  }

  const filter = {
    productId: { $in: productIds },
    ...NOT_REMOVED,
    ...(rating !== undefined ? { rating } : {}),
  };
  const total = await Review.countDocuments(filter);
  const reviews = await Review.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean<IReview[]>();

  res.status(200).json({
    success: true,
    message: "Reviews fetched",
    data: {
      reviews: await toReviewResponses(reviews, { withProduct: true }),
      pagination: { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    },
  });
};

/** Admin moderation list: all reviews (incl. removed flags), optional product/rating/search filters. */
export const listAdminReviews: RequestHandler = async (req, res) => {
  const parsed = adminListQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { page, pageSize, productId, rating, search } = parsed.data;
  if (productId !== undefined && !isValidObjectId(productId)) {
    throw new ApiError(400, "Invalid productId");
  }
  const filter: Record<string, unknown> = {};
  if (productId) filter.productId = productId;
  if (rating !== undefined) filter.rating = rating;
  if (search) filter.comment = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };

  const total = await Review.countDocuments(filter);
  const reviews = await Review.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean<IReview[]>();

  res.status(200).json({
    success: true,
    message: "Reviews fetched",
    data: {
      reviews: await toReviewResponses(reviews, { withProduct: true, withRemoval: true }),
      pagination: { total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    },
  });
};

/** Admin soft-remove with a required reason; excluded from lists/ratings afterwards. */
export const removeReview: RequestHandler = async (req, res) => {
  const parsed = removeReviewSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const review = await findReviewOrThrow(paramId(req));
  if (review.removedAt) {
    throw new ApiError(409, "Review is already removed");
  }
  const updated = await Review.findByIdAndUpdate(
    review._id,
    {
      $set: {
        removedAt: new Date(),
        removedBy: getAuthUserId(req),
        removalReason: parsed.data.reason,
      },
    },
    { returnDocument: "after", runValidators: true },
  ).lean<IReview>();
  if (!updated) {
    throw new ApiError(404, "Review not found");
  }
  await recomputeProductRating(String(updated.productId));

  const [data] = await toReviewResponses([updated], { withProduct: true, withRemoval: true });
  res.status(200).json({ success: true, message: "Review removed", data });
};
