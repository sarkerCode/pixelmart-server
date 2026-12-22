import { Router } from "express";

import { verifyAdmin, verifyBuyer, verifySeller, verifyToken } from "../../middleware/auth";
import { getAdminStats, getBuyerStats, getSellerStats } from "./stats.controller";

export const statsRouter = Router();

// Dashboard aggregation stats (S16), ownership-scoped per role.
statsRouter.get("/buyer", verifyToken, verifyBuyer, getBuyerStats);
statsRouter.get("/seller", verifyToken, verifySeller, getSellerStats);
statsRouter.get("/admin", verifyToken, verifyAdmin, getAdminStats);
