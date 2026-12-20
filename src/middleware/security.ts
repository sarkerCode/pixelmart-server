import helmet from "helmet";

/** Baseline security headers (CSP, nosniff, frame/referrer policies, …). */
export const securityHeaders = helmet();
