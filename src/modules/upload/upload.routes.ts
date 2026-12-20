import { Router } from "express";

import { verifyToken } from "../../middleware/auth";
import { uploadImage } from "./upload.controller";

export const uploadRouter = Router();

uploadRouter.post("/imgbb", verifyToken, uploadImage);
