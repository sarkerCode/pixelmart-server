import cors from "cors";

import { env } from "../config";
import { ApiError } from "../utils/ApiError";

function normalizeOrigin(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function isLocalhostOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return (
      url.protocol === "http:" &&
      (url.hostname === "localhost" ||
        url.hostname === "127.0.0.1" ||
        url.hostname === "[::1]")
    );
  } catch {
    return false;
  }
}

const allowedOrigin = env.clientUrl ? normalizeOrigin(env.clientUrl) : null;

/**
 * Allowlist CORS: exact CLIENT_URL origin only (+ any localhost origin
 * outside production for local dev). Never `*` — credentials are enabled,
 * so a wildcard would be unsafe and is rejected by browsers anyway.
 * Requests without an Origin header (curl, server-to-server) pass through.
 */
export const corsMiddleware = cors({
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  origin(origin, callback) {
    if (!origin) {
      callback(null, true);
      return;
    }
    const normalized = normalizeOrigin(origin);
    if (normalized && allowedOrigin && normalized === allowedOrigin) {
      callback(null, true);
      return;
    }
    if (env.nodeEnv !== "production" && isLocalhostOrigin(origin)) {
      callback(null, true);
      return;
    }
    callback(new ApiError(403, "Origin not allowed by CORS"));
  },
});
