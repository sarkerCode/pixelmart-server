import express from "express";

const app = express();

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "PixelMart server is healthy",
    data: {
      status: "ok",
      timestamp: new Date().toISOString(),
    },
  });
});

export default app;
