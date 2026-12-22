import type { NextFunction, Request, Response } from "express";

import { ApiError } from "../utils/ApiError";

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.path}`,
  });
}

function isBodyParseError(err: unknown): boolean {
  return (
    err instanceof SyntaxError &&
    (err as { type?: string }).type === "entity.parse.failed"
  );
}

/** body-parser rejects oversized JSON with type `entity.too.large` (413). */
function isPayloadTooLargeError(err: unknown): boolean {
  return (
    err instanceof Error &&
    ((err as { type?: string }).type === "entity.too.large" ||
      (err as { status?: number }).status === 413)
  );
}

/**
 * Central error handler. ApiError (and JSON parse failures) return their
 * safe client message; anything else is logged by error name only and
 * returned as a generic 500 — internals/secrets never leak to clients.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (isBodyParseError(err)) {
    res.status(400).json({ success: false, message: "Invalid JSON body" });
    return;
  }

  if (isPayloadTooLargeError(err)) {
    res.status(413).json({ success: false, message: "Request body is too large" });
    return;
  }

  if (err instanceof ApiError) {
    res
      .status(err.statusCode)
      .json({ success: false, message: err.message });
    return;
  }

  console.error(`Unhandled error: ${err instanceof Error ? err.name : "UnknownError"}`);
  res.status(500).json({ success: false, message: "Internal server error" });
}
