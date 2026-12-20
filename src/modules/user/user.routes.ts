import { Router } from "express";

import { verifyAdmin, verifyToken } from "../../middleware/auth";
import {
  changeUserRole,
  changeUserStatus,
  getMe,
  getPublicSeller,
  listUsers,
  updateMe,
} from "./user.controller";

export const userRouter = Router();

userRouter.get("/me", verifyToken, getMe);
userRouter.patch("/me", verifyToken, updateMe);
userRouter.get("/sellers/:id", getPublicSeller);
userRouter.get("/", verifyToken, verifyAdmin, listUsers);
userRouter.patch("/:id/role", verifyToken, verifyAdmin, changeUserRole);
userRouter.patch("/:id/status", verifyToken, verifyAdmin, changeUserStatus);
