import type { Request, RequestHandler } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";

import { getAuthUserId } from "../../middleware/auth";
import { User } from "../user/user.model";
import { ApiError } from "../../utils/ApiError";
import {
  SellerApplication,
  type ISellerApplication,
  type SellerApplicationStatus,
} from "./sellerApplication.model";

interface ApplicantSummary {
  id: string;
  name: string;
  email: string;
  image: string | null;
}

function toApplicationResponse(
  application: ISellerApplication,
  applicant?: ApplicantSummary | null,
) {
  return {
    id: String(application._id),
    userId: String(application.userId),
    storeName: application.storeName,
    storeDescription: application.storeDescription,
    status: application.status,
    reason: application.reason ?? null,
    createdAt: application.createdAt,
    updatedAt: application.updatedAt,
    ...(applicant !== undefined ? { user: applicant } : {}),
  };
}

async function applicantSummary(
  userId: ISellerApplication["userId"],
): Promise<ApplicantSummary | null> {
  const user = await User.findById(userId).select("name email image").lean();
  if (!user) return null;
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    image: user.image ?? null,
  };
}

function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "Invalid request body";
  const field = issue.path.join(".");
  return field ? `Invalid ${field}: ${issue.message}` : issue.message;
}

const submitSchema = z.object({
  storeName: z.string().trim().min(1, "Store name is required").max(100, "Store name is too long"),
  storeDescription: z
    .string()
    .trim()
    .min(1, "Store description is required")
    .max(1000, "Store description is too long"),
});

const rejectSchema = z.object({
  reason: z.string().trim().min(1, "Reason is required").max(500, "Reason is too long"),
});

const listQuerySchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

function paramId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? (raw[0] ?? "") : (raw ?? "");
}

async function findApplicationOrThrow(id: string): Promise<ISellerApplication> {
  if (!isValidObjectId(id)) {
    throw new ApiError(404, "Seller application not found");
  }
  const application = await SellerApplication.findById(id).lean<ISellerApplication>();
  if (!application) {
    throw new ApiError(404, "Seller application not found");
  }
  return application;
}

/** Buyer submits an application; one pending application per user at a time. */
export const submitApplication: RequestHandler = async (req, res) => {
  const parsed = submitSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const userId = getAuthUserId(req);
  const pending = await SellerApplication.findOne({
    userId,
    status: "pending",
  }).lean();
  if (pending) {
    throw new ApiError(409, "You already have a pending seller application");
  }
  const application = await SellerApplication.create({
    userId,
    storeName: parsed.data.storeName,
    storeDescription: parsed.data.storeDescription,
  });
  res.status(201).json({
    success: true,
    message: "Seller application submitted",
    data: toApplicationResponse(application),
  });
};

/** The caller's most recent application (or null) for the status card. */
export const getMyApplication: RequestHandler = async (req, res) => {
  const application = await SellerApplication.findOne({
    userId: getAuthUserId(req),
  })
    .sort({ createdAt: -1 })
    .lean<ISellerApplication>();
  res.status(200).json({
    success: true,
    message: "Seller application fetched",
    data: application ? toApplicationResponse(application) : null,
  });
};

/** Admin queue: applications (optionally by status) with applicant summaries. */
export const listApplications: RequestHandler = async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const { status, page, pageSize } = parsed.data;
  const filter = status ? { status } : {};
  const total = await SellerApplication.countDocuments(filter);
  const applications = await SellerApplication.find(filter)
    .sort({ createdAt: -1 })
    .skip((page - 1) * pageSize)
    .limit(pageSize)
    .lean<ISellerApplication[]>();

  const withApplicants = await Promise.all(
    applications.map(async (application) => ({
      application,
      applicant: await applicantSummary(application.userId),
    })),
  );

  res.status(200).json({
    success: true,
    message: "Seller applications fetched",
    data: {
      applications: withApplicants.map(({ application, applicant }) =>
        toApplicationResponse(application, applicant),
      ),
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    },
  });
};

export const getApplicationDetail: RequestHandler = async (req, res) => {
  const application = await findApplicationOrThrow(paramId(req));
  const applicant = await applicantSummary(application.userId);
  res.status(200).json({
    success: true,
    message: "Seller application fetched",
    data: toApplicationResponse(application, applicant),
  });
};

/**
 * Approves atomically: application status flips and the applicant's role
 * becomes seller in the same Mongo transaction — either both land or
 * neither does. Only pending applications can be approved.
 */
export const approveApplication: RequestHandler = async (req, res) => {
  const id = paramId(req);
  if (!isValidObjectId(id)) {
    throw new ApiError(404, "Seller application not found");
  }

  const session = await SellerApplication.startSession();
  let approved: ISellerApplication | null = null;
  try {
    await session.withTransaction(async () => {
      const application = await SellerApplication.findById(id).session(session);
      if (!application) {
        throw new ApiError(404, "Seller application not found");
      }
      if (application.status !== ("pending" satisfies SellerApplicationStatus)) {
        throw new ApiError(409, "Seller application is not pending");
      }
      application.status = "approved";
      application.reason = undefined;
      await application.save({ session });

      const user = await User.findByIdAndUpdate(
        application.userId,
        { $set: { role: "seller" } },
        { session, new: true },
      );
      if (!user) {
        throw new ApiError(404, "Applicant user not found");
      }
      approved = application.toObject() as ISellerApplication;
    });
  } finally {
    await session.endSession();
  }

  const applicant = approved
    ? await applicantSummary((approved as ISellerApplication).userId)
    : null;
  res.status(200).json({
    success: true,
    message: "Seller application approved",
    data: approved ? toApplicationResponse(approved, applicant) : null,
  });
};

/** Rejects a pending application; a reason is required and stored for the applicant. */
export const rejectApplication: RequestHandler = async (req, res) => {
  const parsed = rejectSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    throw new ApiError(400, firstIssue(parsed.error));
  }
  const target = await findApplicationOrThrow(paramId(req));
  if (target.status !== "pending") {
    throw new ApiError(409, "Seller application is not pending");
  }
  const updated = await SellerApplication.findOneAndUpdate(
    { _id: target._id, status: "pending" },
    { $set: { status: "rejected", reason: parsed.data.reason } },
    { new: true, runValidators: true },
  ).lean<ISellerApplication>();
  if (!updated) {
    throw new ApiError(409, "Seller application is not pending");
  }
  const applicant = await applicantSummary(updated.userId);
  res.status(200).json({
    success: true,
    message: "Seller application rejected",
    data: toApplicationResponse(updated, applicant),
  });
};
