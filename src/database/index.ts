import mongoose from "mongoose";

import { env } from "../config";

type MongooseCache = {
  promise: Promise<typeof mongoose> | null;
  conn: typeof mongoose | null;
};

const globalForMongoose = globalThis as typeof globalThis & {
  _pixelmartMongooseCache?: MongooseCache;
};

// Cached on globalThis so serverless invocations reuse one connection
// instead of opening a new pool per request (master plan D2/S3).
const cache: MongooseCache =
  globalForMongoose._pixelmartMongooseCache ??
  (globalForMongoose._pixelmartMongooseCache = { promise: null, conn: null });

export type DatabaseState =
  | "connected"
  | "connecting"
  | "disconnecting"
  | "disconnected";

export function getDatabaseState(): DatabaseState {
  switch (mongoose.connection.readyState) {
    case 1:
      return "connected";
    case 2:
      return "connecting";
    case 3:
      return "disconnecting";
    default:
      return "disconnected";
  }
}

/** Connects to MongoDB (Atlas) once; concurrent/cold-start callers share the promise. */
export async function connectDB(): Promise<typeof mongoose> {
  if (cache.conn && getDatabaseState() === "connected") {
    return cache.conn;
  }
  // A cached connection can outlive the driver's sockets (serverless
  // instances are frozen between invocations and Atlas drops idle
  // connections). Handing that dead connection out would make every
  // query buffer until timeout, so drop the stale cache and reconnect.
  if (getDatabaseState() !== "connecting") {
    cache.conn = null;
    cache.promise = null;
  }
  if (!cache.promise) {
    // Explicit database name (renamed from the driver-default `test` on the
    // shared cluster; data copied over). Matches the client Better Auth
    // store in pixelmart-client/lib/auth.ts.
    cache.promise = mongoose.connect(env.mongoDbUri, { dbName: "pixelmartdb" });
  }
  try {
    cache.conn = await cache.promise;
    return cache.conn;
  } catch {
    // Never log the raw driver error: it may embed connection details.
    cache.promise = null;
    throw new Error("Failed to connect to MongoDB");
  }
}

/** Disconnects and clears the cache so a later connectDB() starts fresh. */
export async function disconnectDB(): Promise<void> {
  cache.promise = null;
  cache.conn = null;
  await mongoose.disconnect();
}
