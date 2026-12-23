import type { NextFunction, Request, Response } from "express";
import type { JWTPayload } from "jose";

import { env } from "../config";
import { User, type UserRole, type UserStatus } from "../modules/user/user.model";
import { ApiError } from "../utils/ApiError";

export interface AuthUser {
  id: string;
  role: UserRole;
  status: UserStatus;
}

/**
 * JWT issuer = the Better Auth origin (client). Configured via
 * BETTER_AUTH_URL, falling back to CLIENT_URL (same origin). JWKS is
 * served by the client at `<issuer>/api/auth/jwks` (C5 JWT plugin).
 */
function resolveIssuer(): string | null {
  const raw = env.betterAuthUrl ?? env.clientUrl;
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

/**
 * jose v6 is ESM-only ("type": "module", no CJS entry); this server
 * compiles to CommonJS, where a static require() of it crashes on
 * Vercel with ERR_REQUIRE_ESM. Load it lazily via dynamic import()
 * (preserved natively by @vercel/node's esbuild) and cache both the
 * module promise and the JWKS handle.
 */
type JoseModule = typeof import("jose");

let josePromise: Promise<JoseModule> | null = null;

function loadJose(): Promise<JoseModule> {
  josePromise ??= import("jose");
  return josePromise;
}

let cachedJwks: ReturnType<JoseModule["createRemoteJWKSet"]> | null = null;

async function getJwks(
  issuer: string,
): Promise<ReturnType<JoseModule["createRemoteJWKSet"]>> {
  if (!cachedJwks) {
    const { createRemoteJWKSet } = await loadJose();
    cachedJwks = createRemoteJWKSet(new URL(`${issuer}/api/auth/jwks`), {
      timeoutDuration: 5000,
    });
  }
  return cachedJwks;
}

function bearerToken(req: Request): string | null {
  const header = req.header("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ? match[1].trim() : null;
}

/**
 * Verifies the Better Auth JWT (signature via remote JWKS, issuer, expiry)
 * and then loads the **current** role/status from the user mirror.
 * JWT role/status claims are issuance-time snapshots and are never trusted
 * for authorization — blocking or role changes apply immediately.
 *
 * 401 missing/invalid/expired token or unknown user · 403 blocked user ·
 * 500 when no issuer is configured (`BETTER_AUTH_URL`/`CLIENT_URL` unset).
 */
export async function verifyToken(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const issuer = resolveIssuer();
    if (!issuer) {
      next(new ApiError(500, "Authentication is not configured"));
      return;
    }

    const header = req.header("authorization");
    if (!header) {
      next(new ApiError(401, "Authentication token is required"));
      return;
    }
    const token = bearerToken(req);
    if (!token) {
      next(new ApiError(401, "Invalid authentication token"));
      return;
    }

    let payload: JWTPayload;
    try {
      const { jwtVerify } = await loadJose();
      const verified = await jwtVerify(token, await getJwks(issuer), {
        issuer,
        algorithms: ["EdDSA", "ES256"],
      });
      payload = verified.payload;
    } catch {
      next(new ApiError(401, "Invalid or expired token"));
      return;
    }

    const subject = typeof payload.sub === "string" ? payload.sub : "";
    if (!subject) {
      next(new ApiError(401, "Invalid authentication token"));
      return;
    }

    let user: { _id: unknown; role: UserRole; status: UserStatus } | null;
    try {
      user = await User.findById(subject).select("role status").lean();
    } catch (err) {
      if (err instanceof Error && err.name === "CastError") {
        next(new ApiError(401, "Invalid authentication token"));
        return;
      }
      next(err);
      return;
    }

    if (!user) {
      next(new ApiError(401, "Invalid authentication token"));
      return;
    }
    if (user.status === "blocked") {
      next(new ApiError(403, "Your account is blocked"));
      return;
    }

    req.authUser = {
      id: String(user._id),
      role: user.role,
      status: user.status,
    };
    next();
  } catch (err) {
    next(err);
  }
}

/** Role guard factory. Use after verifyToken: `verifyToken, verifyAdmin, handler`. */
export function requireRole(role: UserRole, message: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      next(new ApiError(401, "Authentication token is required"));
      return;
    }
    if (req.authUser.role !== role) {
      next(new ApiError(403, message));
      return;
    }
    next();
  };
}

export const verifyBuyer = requireRole("buyer", "Buyer access required");
export const verifySeller = requireRole("seller", "Seller access required");
export const verifyAdmin = requireRole("admin", "Admin access required");

/** Id comparison tolerant of ObjectId/string mix from refs and JWT subjects. */
export function isSameId(a: unknown, b: unknown): boolean {
  return a != null && b != null && String(a) === String(b);
}

export function isOwner(ownerId: unknown, userId: unknown): boolean {
  return isSameId(ownerId, userId);
}

export function assertOwner(ownerId: unknown, userId: unknown): void {
  if (!isOwner(ownerId, userId)) {
    throw new ApiError(403, "You do not own this resource");
  }
}

/** Authenticated user id from verifyToken; throws 401 if absent (guard misuse). */
export function getAuthUserId(req: Request): string {
  if (!req.authUser) {
    throw new ApiError(401, "Authentication token is required");
  }
  return req.authUser.id;
}
