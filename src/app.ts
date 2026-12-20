import express from "express";

import { getDatabaseState } from "./database";

const app = express();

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

export default app;
