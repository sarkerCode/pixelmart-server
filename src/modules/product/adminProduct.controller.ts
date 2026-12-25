import type { Request, RequestHandler } from "express";
import { del } from "@vercel/blob";
import { isValidObjectId } from "mongoose";
import { z } from "zod";

import { env } from "../../config";
import { ApiError } from "../../utils/ApiError";
import { findProductOrThrow, toProductResponse } from "./product.controller";
import { Product, type IProduct } from "./product.model";
import { User } from "../user/user.model";

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(["pending", "approved", "rejected", "archived"]).optional(),
  categoryId: z.string().trim().optional(),
  search: z.string().trim().max(100).optional(),
});

const rejectSchema = z.object({
  reason: z.string().trim().min(1, "Reason is required").max(500, "Reason is too long"),
});

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request body";
  const field = issue.path.join(".");
  return field ? `Invalid ${field}: ${issue.message}` : issue.message;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function paramId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
}

/** Admin DTO enrichment: seller name/email so the table never shows raw IDs. */
async function toAdminProductResponses(products: IProduct[]) {
  const sellerIds = [...new Set(products.map((p) => String(p.sellerId)))];
  const sellers = sellerIds.length
    ? await User.find({ _id: { $in: sellerIds } }).select("name email").lean()
    : [];
  const sellerById = new Map(
    sellers.map((s) => [
      String(s._id),
      { id: String(s._id), name: s.name, email: s.email },
    ]),
  );
  return products.map((product) => ({
    ...toProductResponse(product),
    seller: sellerById.get(String(product.sellerId)) ?? null,
  }));
}

/** Admin moderation list: every status, newest first, filterable. */
export const listAdminProducts: RequestHandler = async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { page, pageSize, status, categoryId, search } = parsed.data;
  if (categoryId !== undefined && !isValidObjectId(categoryId)) {
    throw new ApiError(400, "Invalid categoryId");
  }
  const filter: {
    status?: IProduct["status"];
    categoryId?: string;
    name?: RegExp;
  } = {};
  if (status) filter.status = status;
  if (categoryId) filter.categoryId = categoryId;
  if (search) filter.name = new RegExp(escapeRegExp(search), "i");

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
      products: await toAdminProductResponses(products),
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    },
  });
};

export const getAdminProduct: RequestHandler = async (req, res) => {
  const product = await findProductOrThrow(paramId(req));
  const [data] = await toAdminProductResponses([product]);
  res.status(200).json({
    success: true,
    message: "Product fetched",
    data,
  });
};

/** Pending -> approved (clears any prior rejection reason). */
export const approveProduct: RequestHandler = async (req, res) => {
  const target = await findProductOrThrow(paramId(req));
  const updated = await Product.findOneAndUpdate(
    { _id: target._id, status: "pending" },
    { $set: { status: "approved" }, $unset: { rejectionReason: "" } },
    { new: true, runValidators: true },
  ).lean<IProduct>();
  if (!updated) {
    throw new ApiError(409, "Only pending products can be approved");
  }
  res.status(200).json({
    success: true,
    message: "Product approved",
    data: toProductResponse(updated),
  });
};

/** Pending -> rejected; the reason is stored for the seller to see. */
export const rejectProduct: RequestHandler = async (req, res) => {
  const parsed = rejectSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const target = await findProductOrThrow(paramId(req));
  const updated = await Product.findOneAndUpdate(
    { _id: target._id, status: "pending" },
    { $set: { status: "rejected", rejectionReason: parsed.data.reason } },
    { new: true, runValidators: true },
  ).lean<IProduct>();
  if (!updated) {
    throw new ApiError(409, "Only pending products can be rejected");
  }
  res.status(200).json({
    success: true,
    message: "Product rejected",
    data: toProductResponse(updated),
  });
};

/** Admin archive (any status; idempotent for already-archived products). */
export const archiveAdminProduct: RequestHandler = async (req, res) => {
  const target = await findProductOrThrow(paramId(req));
  const updated =
    target.status === "archived"
      ? target
      : await Product.findByIdAndUpdate(
          target._id,
          { $set: { status: "archived" } },
          { new: true, runValidators: true },
        ).lean<IProduct>();
  res.status(200).json({
    success: true,
    message: "Product archived",
    data: toProductResponse(updated ?? target),
  });
};

/** Archived -> approved (product goes live again; clears any prior rejection reason). */
export const restoreAdminProduct: RequestHandler = async (req, res) => {
  const target = await findProductOrThrow(paramId(req));
  const updated = await Product.findOneAndUpdate(
    { _id: target._id, status: "archived" },
    { $set: { status: "approved" }, $unset: { rejectionReason: "" } },
    { new: true, runValidators: true },
  ).lean<IProduct>();
  if (!updated) {
    throw new ApiError(409, "Only archived products can be restored");
  }
  res.status(200).json({
    success: true,
    message: "Product restored",
    data: toProductResponse(updated),
  });
};

/**
 * Hard delete (admin): removes the document and best-effort deletes the
 * private Blob file. Blob failures are logged by pathname only and never
 * block moderation; an orphaned blob can be swept later.
 */
export const deleteAdminProduct: RequestHandler = async (req, res) => {
  const target = await findProductOrThrow(paramId(req));
  await Product.deleteOne({ _id: target._id });

  if (env.blobReadWriteToken && target.storageKey) {
    try {
      await del(target.storageKey, { token: env.blobReadWriteToken });
    } catch {
      console.error(
        `Blob cleanup failed for deleted product file: ${target.storageKey}`,
      );
    }
  }

  res.status(200).json({
    success: true,
    message: "Product deleted",
    data: toProductResponse(target),
  });
};
