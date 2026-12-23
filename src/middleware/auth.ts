import {
  createPublicKey,
  verify as verifySignature,
  type webcrypto,
} from "node:crypto";

import type { NextFunction, Request, Response } from "express";

import { env } from "../config";
import { User, type UserRole, type UserStatus } from "../modules/user/user.model";
import { ApiError } from "../utils/ApiError";

export interface AuthUser {
  id: string;
  role: UserRole;
  status: UserStatus;
}

/**
 * JWT issuer = the Better Auth origin (client). JWKS is served by the
 * client at `<issuer>/api/auth/jwks` (C5 JWT plugin).
 *
 * CLIENT_URL is authoritative: it is the browser origin already trusted
 * by CORS, and Better Auth runs in that same Next.js app, so the JWKS can
 * only live there. BETTER_AUTH_URL is a documented alias used as a
 * fallback (local dev); if it points anywhere else (e.g. a leftover
 * localhost value on Vercel), preferring it would reject every real token.
 */
function resolveIssuer(): string | null {
  const raw = env.clientUrl ?? env.betterAuthUrl;
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

/** Verification failure with a static, secret-free message (safe to log). */
class JwtError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JwtError";
  }
}

interface JwkKey {
  kty?: string;
  kid?: string;
  alg?: string;
  crv?: string;
  x?: string;
  y?: string;
  n?: string;
  e?: string;
}

interface JwtPayload {
  iss?: unknown;
  exp?: unknown;
  sub?: unknown;
  [claim: string]: unknown;
}

const JWKS_TTL_MS = 5 * 60_000;

let cachedKeys: { keys: JwkKey[]; fetchedAt: number } | null = null;

/**
 * Fetches the client's JWKS (C5 JWT plugin), cached for a few minutes.
 *
 * Verification uses node:crypto instead of jose on purpose: jose v6 is
 * ESM-only and @vercel/node bundles this function to CommonJS, where the
 * dynamic import is rewritten to require() and crashes in production
 * with ERR_REQUIRE_ESM. node:crypto has no module-format pitfalls.
 */
async function getKeys(issuer: string): Promise<JwkKey[]> {
  if (cachedKeys && Date.now() - cachedKeys.fetchedAt < JWKS_TTL_MS) {
    return cachedKeys.keys;
  }
  const response = await fetch(`${issuer}/api/auth/jwks`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new JwtError(`JWKS fetch failed with status ${response.status}`);
  }
  const body = (await response.json()) as { keys?: unknown };
  const keys = Array.isArray(body.keys) ? (body.keys as JwkKey[]) : [];
  cachedKeys = { keys, fetchedAt: Date.now() };
  return keys;
}

/**
 * Verifies a Better Auth JWT with node:crypto: EdDSA (Ed25519) or ES256
 * signature against the client JWKS, plus issuer and expiry claims.
 * Throws JwtError on any failure; the caller maps that to a 401.
 */
async function verifyJwt(token: string, issuer: string): Promise<JwtPayload> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new JwtError("Malformed token");
  const [encodedHeader, encodedPayload, encodedSignature] = parts as [
    string,
    string,
    string,
  ];

  let header: { alg?: unknown; kid?: unknown };
  let payload: JwtPayload;
  try {
    header = JSON.parse(
      Buffer.from(encodedHeader, "base64url").toString("utf8"),
    ) as { alg?: unknown; kid?: unknown };
    payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as JwtPayload;
  } catch {
    throw new JwtError("Unparsable token");
  }

  if (payload.iss !== issuer) throw new JwtError("Issuer mismatch");
  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= now) {
    throw new JwtError("Token expired");
  }

  const keys = await getKeys(issuer);
  const kid = typeof header.kid === "string" ? header.kid : null;
  const matching = kid ? keys.filter((key) => key.kid === kid) : [];
  const key =
    matching[0] ?? (keys.length === 1 ? keys[0] : undefined);
  if (!key) throw new JwtError("No matching signing key");

  const publicKey = createPublicKey({
    key: key as webcrypto.JsonWebKey,
    format: "jwk",
  });
  const data = Buffer.from(`${encodedHeader}.${encodedPayload}`);
  const signature = Buffer.from(encodedSignature, "base64url");
  let valid = false;
  if (header.alg === "EdDSA") {
    valid = verifySignature(null, data, publicKey, signature);
  } else if (header.alg === "ES256") {
    valid = verifySignature("sha256", data, publicKey, signature);
  }
  if (!valid) throw new JwtError("Invalid signature");

  return payload;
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

    let payload: JwtPayload;
    try {
      payload = await verifyJwt(token, issuer);
    } catch (err) {
      // Secret-free diagnostics: static messages from verifyJwt, or the
      // error class name for anything else (never the token itself).
      const reason =
        err instanceof JwtError
          ? err.message
          : err instanceof Error
            ? err.name
            : "unknown";
      console.error(`JWT verification failed [${reason}] issuer=${issuer}`);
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
