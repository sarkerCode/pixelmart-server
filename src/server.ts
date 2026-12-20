import type { Server } from "node:http";

import app from "./app";
import { env } from "./config";
import { connectDB, disconnectDB } from "./database";

let server: Server | undefined;
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, shutting down gracefully...`);

  if (server) {
    await new Promise<void>((resolve) => {
      server?.close(() => resolve());
    });
  }
  await disconnectDB();
  console.log("Shutdown complete");
  process.exit(0);
}

async function start(): Promise<void> {
  try {
    await connectDB();
  } catch {
    console.error("Failed to start PixelMart server: database connection failed");
    process.exit(1);
  }

  console.log("Connected to MongoDB");

  server = app.listen(env.port, () => {
    console.log(`PixelMart server listening on http://localhost:${env.port}`);
  });

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

void start();
