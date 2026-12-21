import { Router } from "express";

import { verifyAdmin, verifyBuyer, verifyToken } from "../../middleware/auth";
import {
  approveApplication,
  getApplicationDetail,
  getMyApplication,
  listApplications,
  rejectApplication,
  submitApplication,
} from "./sellerApplication.controller";

export const sellerApplicationRouter = Router();

sellerApplicationRouter.post("/", verifyToken, verifyBuyer, submitApplication);
sellerApplicationRouter.get("/me", verifyToken, getMyApplication);
sellerApplicationRouter.get("/", verifyToken, verifyAdmin, listApplications);
sellerApplicationRouter.get("/:id", verifyToken, verifyAdmin, getApplicationDetail);
sellerApplicationRouter.patch(
  "/:id/approve",
  verifyToken,
  verifyAdmin,
  approveApplication,
);
sellerApplicationRouter.patch(
  "/:id/reject",
  verifyToken,
  verifyAdmin,
  rejectApplication,
);
