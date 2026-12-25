import { Router } from "express";

import { verifyAdmin, verifySeller, verifyToken } from "../../middleware/auth";
import {
  approveProduct,
  archiveAdminProduct,
  deleteAdminProduct,
  getAdminProduct,
  listAdminProducts,
  rejectProduct,
  restoreAdminProduct,
} from "./adminProduct.controller";
import {
  archiveProduct,
  createProduct,
  getMyProduct,
  listMyProducts,
  updateProduct,
} from "./product.controller";
import { getPublicProduct, listPublicProducts } from "./publicProduct.controller";

export const productRouter = Router();

// Seller-owned CRUD (S10). Public discovery routes join this router at S12
// (GET / and GET /:id), which must stay below the /me routes defined here.
productRouter.post("/", verifyToken, verifySeller, createProduct);
productRouter.get("/admin", verifyToken, verifyAdmin, listAdminProducts);
productRouter.get("/admin/:id", verifyToken, verifyAdmin, getAdminProduct);
productRouter.patch("/admin/:id/approve", verifyToken, verifyAdmin, approveProduct);
productRouter.patch("/admin/:id/reject", verifyToken, verifyAdmin, rejectProduct);
productRouter.patch("/admin/:id/archive", verifyToken, verifyAdmin, archiveAdminProduct);
productRouter.patch("/admin/:id/restore", verifyToken, verifyAdmin, restoreAdminProduct);
productRouter.delete("/admin/:id", verifyToken, verifyAdmin, deleteAdminProduct);
productRouter.get("/me", verifyToken, verifySeller, listMyProducts);
productRouter.get("/me/:id", verifyToken, verifySeller, getMyProduct);
productRouter.patch("/:id", verifyToken, verifySeller, updateProduct);
productRouter.delete("/:id", verifyToken, verifySeller, archiveProduct);

// Public discovery (S12) — registered after /me and /admin literals so
// those segments never collide with the /:id param route.
productRouter.get("/", listPublicProducts);
productRouter.get("/:id", getPublicProduct);
