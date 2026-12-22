import { Router } from "express";

import { verifyBuyer, verifyToken } from "../../middleware/auth";
import { createOrder, getMyOrder, listMyOrders } from "./order.controller";

export const orderRouter = Router();

// Buyer-owned orders (S13). Admin order views arrive with C28.
orderRouter.post("/", verifyToken, verifyBuyer, createOrder);
orderRouter.get("/", verifyToken, verifyBuyer, listMyOrders);
orderRouter.get("/:id", verifyToken, verifyBuyer, getMyOrder);
