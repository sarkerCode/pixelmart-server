import express from "express";

import { getDatabaseState } from "./database";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/errorHandler";
import { corsMiddleware } from "./middleware/cors";
import { requestLogger } from "./middleware/logger";
import { securityHeaders } from "./middleware/security";
import { categoryRouter } from "./modules/category/category.routes";
import { aiRouter } from "./modules/ai/ai.routes";
import { orderRouter } from "./modules/order/order.routes";
import { downloadRouter } from "./modules/download/download.routes";
import { paymentRouter } from "./modules/payment/payment.routes";
import { reviewRouter } from "./modules/review/review.routes";
import { statsRouter } from "./modules/stats/stats.routes";
import { homeRouter } from "./modules/product/home.routes";
import { productRouter } from "./modules/product/product.routes";
import { sellerApplicationRouter } from "./modules/sellerApplication/sellerApplication.routes";
import { uploadRouter } from "./modules/upload/upload.routes";
import { userRouter } from "./modules/user/user.routes";

const app = express();

app.disable("x-powered-by");
app.use(securityHeaders);
app.use(corsMiddleware);
app.use(requestLogger);

// Stripe webhook (S14) must receive the exact raw bytes for signature
// verification, so its raw parser is mounted BEFORE the JSON parser and
// the webhook handler will be registered here. Never let express.json()
// consume this path first.
app.use("/api/payments/webhook", express.raw({ type: "application/json" }));

app.use(express.json());

app.get("/api/health", (_req, res) => {
  const database = getDatabaseState();
  const healthy = database === "connected";

  res.status(healthy ? 200 : 503).json({
    success: healthy,
    message: healthy
      ? "PixelMart server is healthy"
      : "PixelMart server database unavailable",
    data: {
      status: healthy ? "ok" : "degraded",
      database,
      timestamp: new Date().toISOString(),
    },
  });
});

app.use("/api/categories", categoryRouter);
app.use("/api/seller-applications", sellerApplicationRouter);
app.use("/api/products", productRouter);
app.use("/api/home", homeRouter);
app.use("/api/ai", aiRouter);
app.use("/api/orders", orderRouter);
app.use("/api/payments", paymentRouter);
app.use("/api/downloads", downloadRouter);
app.use("/api/reviews", reviewRouter);
app.use("/api/stats", statsRouter);
app.use("/api/users", userRouter);
app.use("/api/uploads", uploadRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
