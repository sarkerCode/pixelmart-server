import { Router } from "express";

import { getHomeFeeds } from "./publicProduct.controller";

export const homeRouter = Router();

homeRouter.get("/", getHomeFeeds);
