import type { Request, RequestHandler } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";

import { getAuthUserId } from "../../middleware/auth";
import { Product } from "../product/product.model";
import { ApiError } from "../../utils/ApiError";
import { User, type IUser } from "./user.model";

type UserDocument = Pick<
  IUser,
  "_id" | "name" | "email" | "image" | "phone" | "bio" | "role" | "status" | "createdAt" | "updatedAt"
>;

function toUserResponse(user: UserDocument) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    phone: user.phone ?? null,
    bio: user.bio ?? null,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request body";
  const field = issue.path.join(".");
  return field ? `Invalid ${field}: ${issue.message}` : issue.message;
}

const updateMeSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100).optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  image: z
    .string()
    .trim()
    .max(2048)
    .refine((value) => value === "" || /^https?:\/\//i.test(value), {
      message: "Image must be an http(s) URL",
    })
    .nullable()
    .optional(),
});

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  role: z.enum(["buyer", "seller", "admin"]).optional(),
  status: z.enum(["active", "blocked"]).optional(),
});

const roleChangeSchema = z.object({
  role: z.enum(["buyer", "seller", "admin"]),
});

const statusChangeSchema = z.object({
  status: z.enum(["active", "blocked"]),
});

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function paramId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
}

async function findTargetUser(id: string): Promise<UserDocument> {
  if (!isValidObjectId(id)) {
    throw new ApiError(404, "User not found");
  }
  const user = await User.findById(id)
    .select("name email image phone bio role status")
    .lean<UserDocument>();
  if (!user) {
    throw new ApiError(404, "User not found");
  }
  return user;
}

/** Guard: the last remaining active admin cannot be demoted or blocked. */
async function assertCanDemoteOrBlock(
  target: UserDocument,
  action: "demote" | "block",
): Promise<void> {
  if (target.role !== "admin" || target.status !== "active") return;
  const activeAdmins = await User.countDocuments({
    role: "admin",
    status: "active",
  });
  if (activeAdmins <= 1) {
    throw new ApiError(400, `Cannot ${action} the last active admin`);
  }
}

export const getMe: RequestHandler = async (req, res) => {
  const user = await findTargetUser(getAuthUserId(req));
  res.status(200).json({
    success: true,
    message: "Profile fetched",
    data: toUserResponse(user),
  });
};

export const updateMe: RequestHandler = async (req, res) => {
  const parsed = updateMeSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const data = parsed.data;
  const updates: Record<string, string | null> = {};
  if (data.name !== undefined) updates.name = data.name;
  if (data.phone !== undefined) updates.phone = data.phone || null;
  if (data.bio !== undefined) updates.bio = data.bio || null;
  if (data.image !== undefined) updates.image = data.image || null;

  // Whitelist only: role/status/email-type fields in the body are stripped
  // by the schema parse above and can never be self-assigned here.
  if (Object.keys(updates).length === 0) {
    throw new ApiError(400, "No updatable fields provided");
  }

  const updated = await User.findByIdAndUpdate(
    getAuthUserId(req),
    { $set: updates },
    { new: true, runValidators: true },
  )
    .select("name email image phone bio role status")
    .lean<UserDocument>();
  if (!updated) {
    throw new ApiError(404, "User not found");
  }
  res.status(200).json({
    success: true,
    message: "Profile updated",
    data: toUserResponse(updated),
  });
};

export const getPublicSeller: RequestHandler = async (req, res) => {
  const id = req.params.id;
  if (!id || !isValidObjectId(id)) {
    throw new ApiError(404, "Seller not found");
  }
  const seller = await User.findOne({ _id: id, role: "seller" })
    .select("name image bio role createdAt")
    .lean();
  if (!seller) {
    throw new ApiError(404, "Seller not found");
  }
  const productCount = await Product.countDocuments({
    sellerId: seller._id,
    status: "approved",
  });
  res.status(200).json({
    success: true,
    message: "Seller profile fetched",
    data: {
      id: String(seller._id),
      name: seller.name,
      image: seller.image ?? null,
      bio: seller.bio ?? null,
      role: seller.role,
      createdAt: seller.createdAt,
      productCount,
    },
  });
};

export const listUsers: RequestHandler = async (req, res) => {
  const parsed = paginationSchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { page, pageSize, search, role, status } = parsed.data;

  const filter: {
    role?: IUser["role"];
    status?: IUser["status"];
    $or?: Array<Record<string, RegExp>>;
  } = {};
  if (role) filter.role = role;
  if (status) filter.status = status;
  if (search) {
    const pattern = new RegExp(escapeRegExp(search), "i");
    filter.$or = [{ name: pattern }, { email: pattern }, { phone: pattern }];
  }

  const total = await User.countDocuments(filter);
  const users = await User.find(filter)
    .select("name email image phone bio role status")
    .sort({ createdAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean<UserDocument[]>();

  res.status(200).json({
    success: true,
    message: "Users fetched",
    data: {
      users: users.map(toUserResponse),
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    },
  });
};

export const changeUserRole: RequestHandler = async (req, res) => {
  const parsed = roleChangeSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const target = await findTargetUser(paramId(req));
  if (parsed.data.role !== "admin") {
    await assertCanDemoteOrBlock(target, "demote");
  }
  const updated = await User.findByIdAndUpdate(
    target._id,
    { $set: { role: parsed.data.role } },
    { new: true, runValidators: true },
  )
    .select("name email image phone bio role status")
    .lean<UserDocument>();
  res.status(200).json({
    success: true,
    message: "User role updated",
    data: updated ? toUserResponse(updated) : null,
  });
};

export const changeUserStatus: RequestHandler = async (req, res) => {
  const parsed = statusChangeSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const target = await findTargetUser(paramId(req));
  if (parsed.data.status === "blocked") {
    await assertCanDemoteOrBlock(target, "block");
  }
  const updated = await User.findByIdAndUpdate(
    target._id,
    { $set: { status: parsed.data.status } },
    { new: true, runValidators: true },
  )
    .select("name email image phone bio role status")
    .lean<UserDocument>();
  res.status(200).json({
    success: true,
    message: parsed.data.status === "blocked" ? "User blocked" : "User unblocked",
    data: updated ? toUserResponse(updated) : null,
  });
};
