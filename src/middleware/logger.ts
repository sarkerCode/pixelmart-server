import type { NextFunction, Request, Response } from "express";

/**
 * Request logging without secrets: method, path (no query string), status,
 * duration. Headers, bodies and query values are never logged.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startedAt = Date.now();
  res.on("finish", () => {
    const durationMs = Date.now() - startedAt;
    console.log(`${req.method} ${req.path} ${res.statusCode} ${durationMs}ms`);
  });
  next();
}
