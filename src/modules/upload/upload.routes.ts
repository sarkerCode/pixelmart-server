import { Router } from "express";

import { uploadRateLimiter } from "../../middleware/rateLimit";

import { verifySeller, verifyToken } from "../../middleware/auth";
import { issueBlobToken, uploadImage } from "./upload.controller";

export const uploadRouter = Router();

uploadRouter.post("/imgbb", uploadRateLimiter, verifyToken, uploadImage);
uploadRouter.post("/blob-token", uploadRateLimiter, verifyToken, verifySeller, issueBlobToken);
