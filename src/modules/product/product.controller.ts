import type { Request, RequestHandler } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";

import { assertOwner, getAuthUserId } from "../../middleware/auth";
import { assertCategoryActive } from "../category/category.service";
import { MAX_PRODUCT_FILE_BYTES } from "../upload/upload.controller";
import { ApiError } from "../../utils/ApiError";
import { Product, type IProduct, type ProductStatus } from "./product.model";

const PRODUCT_STATUSES: ProductStatus[] = [
  "pending",
  "approved",
  "rejected",
  "archived",
];

// Everything a seller may set. Server-owned fields (sellerId, status,
// totalSales, avgRating, ratingCount, rejectionReason) are not in the
// schema, so zod strips them — clients can never forge them.
const productFields = {
  name: z.string().trim().min(1, "Name is required").max(200, "Name is too long"),
  description: z.string().trim().min(1, "Description is required"),
  shortDescription: z.string().trim().max(300, "Short description is too long").optional(),
  images: z.array(z.string().trim().url("Preview must be a URL").max(2048)).max(10).optional(),
  categoryId: z.string().trim().min(1, "Category is required"),
  price: z.number({ message: "Price must be a number" }).finite().min(0, "Price cannot be negative"),
  discountPrice: z
    .number({ message: "Discount price must be a number" })
    .finite()
    .min(0, "Discount price cannot be negative")
    .nullable()
    .optional(),
  tags: z
    .array(z.string().trim().min(1).max(50))
    .max(20)
    .optional(),
  fileType: z.string().trim().min(1, "File type is required").max(50).transform((v) => v.toLowerCase()),
  fileSize: z
    .number({ message: "File size must be a number" })
    .int("File size must be a whole number of bytes")
    .min(1)
    .max(MAX_PRODUCT_FILE_BYTES, "File exceeds the maximum upload size"),
  storageKey: z.string().trim().min(1, "Storage key is required").max(512),
};

const createProductSchema = z.object(productFields).superRefine((data, ctx) => {
  if (data.discountPrice != null && data.discountPrice >= data.price) {
    ctx.addIssue({
      code: "custom",
      path: ["discountPrice"],
      message: "Discount price must be less than price",
    });
  }
});

const updateProductSchema = z.object(productFields).partial();

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["pending", "approved", "rejected", "archived"]).optional(),
});

export function toProductResponse(product: IProduct) {
  return {
    id: String(product._id),
    name: product.name,
    description: product.description,
    shortDescription: product.shortDescription ?? null,
    images: product.images,
    status: product.status,
    sellerId: String(product.sellerId),
    categoryId: String(product.categoryId),
    price: product.price,
    discountPrice: product.discountPrice ?? null,
    tags: product.tags,
    fileType: product.fileType,
    fileSize: product.fileSize,
    storageKey: product.storageKey,
    totalSales: product.totalSales,
    avgRating: product.avgRating,
    ratingCount: product.ratingCount,
    rejectionReason: product.rejectionReason ?? null,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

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

function assertStorageKeyBelongsToSeller(storageKey: string, sellerId: string): void {
  const prefix = `products/${sellerId}/`;
  if (
    !storageKey.startsWith(prefix) ||
    storageKey.includes("\\") ||
    storageKey.split("/").some((segment) => segment === ".." || segment === "")
  ) {
    throw new ApiError(400, `Storage key must start with ${prefix}`);
  }
}

/** Shared lookup for admin moderation (no ownership constraint). */
export async function findProductOrThrow(id: string): Promise<IProduct> {
  if (!isValidObjectId(id)) {
    throw new ApiError(404, "Product not found");
  }
  const product = await Product.findById(id).lean<IProduct>();
  if (!product) {
    throw new ApiError(404, "Product not found");
  }
  return product;
}

async function findOwnProductOrThrow(id: string, sellerId: string): Promise<IProduct> {
  if (!isValidObjectId(id)) {
    throw new ApiError(404, "Product not found");
  }
  const product = await Product.findById(id).lean<IProduct>();
  if (!product) {
    throw new ApiError(404, "Product not found");
  }
  assertOwner(product.sellerId, sellerId);
  return product;
}

/** Seller creates a product: always forced to `pending` for admin review. */
export const createProduct: RequestHandler = async (req, res) => {
  const parsed = createProductSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const sellerId = getAuthUserId(req);
  await assertCategoryActive(parsed.data.categoryId);
  assertStorageKeyBelongsToSeller(parsed.data.storageKey, sellerId);

  const product = await Product.create({
    name: parsed.data.name,
    description: parsed.data.description,
    shortDescription: parsed.data.shortDescription,
    images: parsed.data.images ?? [],
    status: "pending",
    sellerId,
    categoryId: parsed.data.categoryId,
    price: parsed.data.price,
    discountPrice: parsed.data.discountPrice ?? undefined,
    tags: parsed.data.tags ?? [],
    fileType: parsed.data.fileType,
    fileSize: parsed.data.fileSize,
    storageKey: parsed.data.storageKey,
  });
  res.status(201).json({
    success: true,
    message: "Product created",
    data: toProductResponse(product),
  });
};

/** Seller's own products (paginated, optional status filter), newest first. */
export const listMyProducts: RequestHandler = async (req, res) => {
  const parsed = paginationSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { page, pageSize, status } = parsed.data;
  const filter = {
    sellerId: getAuthUserId(req),
    ...(status ? { status } : {}),
  };
  const total = await Product.countDocuments(filter);
  const products = await Product.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean<IProduct[]>();
  res.status(200).json({
    success: true,
    message: "Products fetched",
    data: {
      products: products.map(toProductResponse),
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    },
  });
};

export const getMyProduct: RequestHandler = async (req, res) => {
  const product = await findOwnProductOrThrow(paramId(req), getAuthUserId(req));
  res.status(200).json({
    success: true,
    message: "Product fetched",
    data: toProductResponse(product),
  });
};

/**
 * Seller updates their own product. Any content edit sends the product
 * back to `pending` for re-review (and clears a prior rejection reason);
 * archived products cannot be edited.
 */
export const updateProduct: RequestHandler = async (req, res) => {
  const parsed = updateProductSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  if (Object.keys(parsed.data).length === 0) {
    throw new ApiError(400, "No updatable fields provided");
  }
  const sellerId = getAuthUserId(req);
  const existing = await findOwnProductOrThrow(paramId(req), sellerId);
  if (existing.status === "archived") {
    throw new ApiError(400, "Cannot edit an archived product");
  }

  const data = parsed.data;
  if (data.categoryId !== undefined) {
    await assertCategoryActive(data.categoryId);
  }
  if (data.storageKey !== undefined) {
    assertStorageKeyBelongsToSeller(data.storageKey, sellerId);
  }
  const effectivePrice = data.price ?? existing.price;
  // Explicit null clears the discount; `??` would treat it as unchanged.
  const effectiveDiscount =
    data.discountPrice !== undefined
      ? data.discountPrice
      : existing.discountPrice;
  if (effectiveDiscount != null && effectiveDiscount >= effectivePrice) {
    throw new ApiError(400, "Invalid discountPrice: Discount price must be less than price");
  }

  const updates: Partial<IProduct> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      (updates as Record<string, unknown>)[key] = value;
    }
  }
  // Content changed -> back to moderation queue. The previous rejection
  // reason is dropped with $unset: Mongoose strips `undefined` values
  // from $set, which used to leave the old reason on the pending product.
  updates.status = "pending";

  const updated = await Product.findByIdAndUpdate(
    existing._id,
    { $set: updates, $unset: { rejectionReason: 1 } },
    {
      new: true,
      runValidators: true,
    },
  ).lean<IProduct>();
  res.status(200).json({
    success: true,
    message: "Product updated",
    data: updated ? toProductResponse(updated) : null,
  });
};

/** Seller "delete" is a soft archive: orders/download keys stay intact. */
export const archiveProduct: RequestHandler = async (req, res) => {
  const sellerId = getAuthUserId(req);
  const existing = await findOwnProductOrThrow(paramId(req), sellerId);
  const updated =
    existing.status === "archived"
      ? existing
      : await Product.findByIdAndUpdate(
          existing._id,
          { $set: { status: "archived" } },
          { new: true, runValidators: true },
        ).lean<IProduct>();
  res.status(200).json({
    success: true,
    message: "Product archived",
    data: updated ? toProductResponse(updated) : toProductResponse(existing),
  });
};
