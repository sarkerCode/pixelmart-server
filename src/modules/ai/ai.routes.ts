import { Router } from "express";

import { recommendProducts } from "./ai.controller";

export const aiRouter = Router();

// Public (home widget works for guests); rate limiting arrives at S19.
aiRouter.post("/recommend", recommendProducts);
