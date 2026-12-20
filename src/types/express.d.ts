import type { AuthUser } from "../middleware/auth";

declare global {
  namespace Express {
    interface Request {
      /** Set by verifyToken (S6) from the DB-verified user mirror. */
      authUser?: AuthUser;
    }
  }
}

export {};
