import { Router } from "express";

import { verifyAdmin, verifyBuyer, verifySeller, verifyToken } from "../../middleware/auth";
import {
  createReview,
  deleteMyReview,
  listAdminReviews,
  listMyReviews,
  listProductReviews,
  listSellerReviews,
  removeReview,
  updateMyReview,
} from "./review.controller";

export const reviewRouter = Router();

// Public product reviews (S15).
reviewRouter.get("/product/:id", listProductReviews);

// Buyer-owned reviews (S15): paid-only create, own update/delete.
reviewRouter.post("/", verifyToken, verifyBuyer, createReview);
reviewRouter.get("/me", verifyToken, verifyBuyer, listMyReviews);
reviewRouter.get("/seller", verifyToken, verifySeller, listSellerReviews);
reviewRouter.patch("/:id", verifyToken, verifyBuyer, updateMyReview);
reviewRouter.delete("/:id", verifyToken, verifyBuyer, deleteMyReview);

// Admin moderation (S15): list all + soft-remove with reason.
reviewRouter.get("/", verifyToken, verifyAdmin, listAdminReviews);
reviewRouter.patch("/:id/remove", verifyToken, verifyAdmin, removeReview);
