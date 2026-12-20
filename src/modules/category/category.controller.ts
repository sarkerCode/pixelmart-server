import type { RequestHandler } from "express";
import { z } from "zod";

import { ApiError } from "../../utils/ApiError";
import { Category, type ICategory } from "./category.model";
import { findCategoryByIdOrThrow } from "./category.service";

function toCategoryResponse(category: ICategory) {
  return {
    id: String(category._id),
    name: category.name,
    isActive: category.isActive,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
  };
}

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request body";
  const field = issue.path.join(".");
  return field ? `Invalid ${field}: ${issue.message}` : issue.message;
}

const createCategorySchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100, "Name is too long"),
});

const updateCategorySchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100, "Name is too long"),
});

const categoryStatusSchema = z.object({
  isActive: z.boolean({ message: "isActive must be true or false" }),
});

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function assertNameAvailable(name: string, excludeId?: string): Promise<void> {
  const pattern = new RegExp(`^${escapeRegExp(name)}$`, "i");
  const existing = await Category.findOne({
    name: pattern,
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  }).lean();
  if (existing) {
    throw new ApiError(409, "Category name already exists");
  }
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    err !== null &&
    typeof err === "object" &&
    (err as { code?: unknown }).code === 11000
  );
}

function paramId(req: import("express").Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
}

/** Public: active categories only, alphabetical (drives selects/filters). */
export const listActiveCategories: RequestHandler = async (_req, res) => {
  const categories = await Category.find({ isActive: true })
    .sort({ name: 1 })
    .lean<ICategory[]>();
  res.status(200).json({
    success: true,
    message: "Categories fetched",
    data: categories.map(toCategoryResponse),
  });
};

/** Admin: every category including inactive, alphabetical. */
export const listAllCategories: RequestHandler = async (_req, res) => {
  const categories = await Category.find({}).sort({ name: 1 }).lean<ICategory[]>();
  res.status(200).json({
    success: true,
    message: "Categories fetched",
    data: categories.map(toCategoryResponse),
  });
};

export const createCategory: RequestHandler = async (req, res) => {
  const parsed = createCategorySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  await assertNameAvailable(parsed.data.name);
  let category: ICategory;
  try {
    category = await Category.create({ name: parsed.data.name });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new ApiError(409, "Category name already exists");
    }
    throw err;
  }
  res.status(201).json({
    success: true,
    message: "Category created",
    data: toCategoryResponse(category),
  });
};

export const updateCategory: RequestHandler = async (req, res) => {
  const parsed = updateCategorySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const target = await findCategoryByIdOrThrow(paramId(req));
  await assertNameAvailable(parsed.data.name, String(target._id));
  let updated: ICategory | null;
  try {
    updated = await Category.findByIdAndUpdate(
      target._id,
      { $set: { name: parsed.data.name } },
      { new: true, runValidators: true },
    ).lean<ICategory>();
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      throw new ApiError(409, "Category name already exists");
    }
    throw err;
  }
  res.status(200).json({
    success: true,
    message: "Category updated",
    data: updated ? toCategoryResponse(updated) : null,
  });
};

/** Activate/deactivate in one call: PATCH { isActive: boolean }. */
export const setCategoryStatus: RequestHandler = async (req, res) => {
  const parsed = categoryStatusSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const target = await findCategoryByIdOrThrow(paramId(req));
  const updated = await Category.findByIdAndUpdate(
    target._id,
    { $set: { isActive: parsed.data.isActive } },
    { new: true, runValidators: true },
  ).lean<ICategory>();
  res.status(200).json({
    success: true,
    message: parsed.data.isActive ? "Category activated" : "Category deactivated",
    data: updated ? toCategoryResponse(updated) : null,
  });
};
