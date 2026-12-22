import { rateLimit } from "express-rate-limit";

const WINDOW_MS = 15 * 60 * 1000;

function limiter(limit: number, message: string) {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { success: false, message },
  });
}

/**
 * Abuse protection for the expensive endpoints (S19). Keyed by client IP
 * (behind Vercel the app sets `trust proxy` in production so the real
 * client IP is used). Auth still runs for uploads, so anonymous traffic
 * can only ever consume quota, never reach the handler.
 */
export const aiRateLimiter = limiter(
  30,
  "Too many AI requests. Please try again in a few minutes.",
);

export const uploadRateLimiter = limiter(
  40,
  "Too many uploads. Please try again in a few minutes.",
);
