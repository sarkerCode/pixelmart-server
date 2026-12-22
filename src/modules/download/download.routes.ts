import { Router } from "express";

import { verifyBuyer, verifyToken } from "../../middleware/auth";
import { downloadProductFile } from "./download.controller";

export const downloadRouter = Router();

// Paid-owner file downloads (S15).
downloadRouter.get("/:id", verifyToken, verifyBuyer, downloadProductFile);
