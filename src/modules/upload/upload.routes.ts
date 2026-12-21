import { Router } from "express";

import { verifySeller, verifyToken } from "../../middleware/auth";
import { issueBlobToken, uploadImage } from "./upload.controller";

export const uploadRouter = Router();

uploadRouter.post("/imgbb", verifyToken, uploadImage);
uploadRouter.post("/blob-token", verifyToken, verifySeller, issueBlobToken);
