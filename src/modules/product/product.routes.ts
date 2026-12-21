import { Router } from "express";

import { verifySeller, verifyToken } from "../../middleware/auth";
import {
  archiveProduct,
  createProduct,
  getMyProduct,
  listMyProducts,
  updateProduct,
} from "./product.controller";

export const productRouter = Router();

// Seller-owned CRUD (S10). Public discovery routes join this router at S12
// (GET / and GET /:id), which must stay below the /me routes defined here.
productRouter.post("/", verifyToken, verifySeller, createProduct);
productRouter.get("/me", verifyToken, verifySeller, listMyProducts);
productRouter.get("/me/:id", verifyToken, verifySeller, getMyProduct);
productRouter.patch("/:id", verifyToken, verifySeller, updateProduct);
productRouter.delete("/:id", verifyToken, verifySeller, archiveProduct);
