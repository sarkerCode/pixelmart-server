import { Router } from "express";

import { verifyAdmin, verifyToken } from "../../middleware/auth";
import {
  createCategory,
  listActiveCategories,
  listAllCategories,
  setCategoryStatus,
  updateCategory,
} from "./category.controller";

export const categoryRouter = Router();

categoryRouter.get("/", listActiveCategories);
categoryRouter.get("/all", verifyToken, verifyAdmin, listAllCategories);
categoryRouter.post("/", verifyToken, verifyAdmin, createCategory);
categoryRouter.patch("/:id", verifyToken, verifyAdmin, updateCategory);
categoryRouter.patch(
  "/:id/status",
  verifyToken,
  verifyAdmin,
  setCategoryStatus,
);
