import { Router } from "express";

import { verifyAdmin, verifyBuyer, verifyToken } from "../../middleware/auth";
import {
  createOrder,
  getAdminOrder,
  getMyOrder,
  listAdminOrders,
  listMyOrders,
} from "./order.controller";

export const orderRouter = Router();

// Buyer-owned orders (S13).
orderRouter.post("/", verifyToken, verifyBuyer, createOrder);
orderRouter.get("/", verifyToken, verifyBuyer, listMyOrders);

// Admin read-only order views (C28) — registered before /:id so the
// literal "admin" segment never reaches the buyer param route.
orderRouter.get("/admin", verifyToken, verifyAdmin, listAdminOrders);
orderRouter.get("/admin/:id", verifyToken, verifyAdmin, getAdminOrder);

orderRouter.get("/:id", verifyToken, verifyBuyer, getMyOrder);
