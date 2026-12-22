import type { IncomingMessage, ServerResponse } from "node:http";

import app from "../src/app";
import { connectDB } from "../src/database";

/**
 * Vercel serverless entrypoint (S20, master plan D2).
 *
 * Express itself is long-lived only in local dev (`src/server.ts`); on
 * Vercel every invocation goes through this handler. The Mongoose
 * connection is cached on `globalThis` (S3), so `connectDB()` is cheap
 * after the first warm invocation and safe for concurrent cold starts.
 * `vercel.json` rewrites every path here, so Express keeps doing all
 * routing exactly as it does locally.
 */
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  try {
    await connectDB();
  } catch {
    // Never surface driver details (they can embed connection info).
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ success: false, message: "Database unavailable" }));
    return;
  }

  app(req, res);
}
