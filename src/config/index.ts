import dotenv from "dotenv";

dotenv.config({ quiet: true });

export type NodeEnv = "development" | "production" | "test";

export interface Env {
  nodeEnv: NodeEnv;
  /** Local dev only; on Vercel the platform handles routing (S20). */
  port: number;
  /** Client origin for CORS (S4) and JWT issuer checks (S6). */
  clientUrl?: string;
  mongoDbUri: string;
  /** Issuer origin for Better Auth JWKS verification (S6). */
  betterAuthUrl?: string;
  // Integration secrets below stay optional at boot; each owning step
  // (S7/S10/S14/S17) enforces presence when it uses its key.
  imgbbApiKey?: string;
  blobReadWriteToken?: string;
  stripeSecretKey?: string;
  stripeWebhookSecret?: string;
  geminiApiKey?: string;
  /** Optional Gemini model override (S17); defaults in the AI module. */
  geminiModel?: string;
}

function optional(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function isValidPort(value: string): boolean {
  if (!/^\d+$/.test(value)) return false;
  const port = Number(value);
  return port >= 1 && port <= 65535;
}

function isValidUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

function loadEnv(): Env {
  const errors: string[] = [];

  const mongoDbUri = optional("MONGODB_URI");
  if (!mongoDbUri) {
    errors.push("MONGODB_URI is required but not set");
  } else if (
    !mongoDbUri.startsWith("mongodb://") &&
    !mongoDbUri.startsWith("mongodb+srv://")
  ) {
    errors.push("MONGODB_URI must start with mongodb:// or mongodb+srv://");
  }

  const nodeEnvRaw = optional("NODE_ENV") ?? "development";
  const nodeEnv = (["development", "production", "test"] as const).find(
    (name) => name === nodeEnvRaw,
  );
  if (!nodeEnv) {
    errors.push("NODE_ENV must be one of: development, production, test");
  }

  const portRaw = optional("PORT") ?? "5000";
  if (!isValidPort(portRaw)) {
    errors.push("PORT must be an integer between 1 and 65535");
  }

  const clientUrl = optional("CLIENT_URL");
  if (clientUrl && !isValidUrl(clientUrl)) {
    errors.push("CLIENT_URL must be a valid URL");
  }

  const betterAuthUrl = optional("BETTER_AUTH_URL");
  if (betterAuthUrl && !isValidUrl(betterAuthUrl)) {
    errors.push("BETTER_AUTH_URL must be a valid URL");
  }

  if (errors.length > 0) {
    // Fail fast at startup. Names/formats only — never log secret values.
    throw new Error(
      `Invalid environment configuration:\n${errors.map((e) => `- ${e}`).join("\n")}`,
    );
  }

  return Object.freeze({
    nodeEnv: nodeEnv as NodeEnv,
    port: Number(portRaw),
    clientUrl,
    mongoDbUri: mongoDbUri as string,
    betterAuthUrl,
    imgbbApiKey: optional("IMGBB_API_KEY"),
    blobReadWriteToken: optional("BLOB_READ_WRITE_TOKEN"),
    stripeSecretKey: optional("STRIPE_SECRET_KEY"),
    stripeWebhookSecret: optional("STRIPE_WEBHOOK_SECRET"),
    geminiApiKey: optional("GEMINI_API_KEY"),
    geminiModel: optional("GEMINI_MODEL"),
  });
}

export const env: Env = loadEnv();
