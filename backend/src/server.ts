import { createApp } from "./app";
import { env } from "./config/env";
import { disconnectPrisma } from "./lib/prisma";
import { closeQueue } from "./queue";

const app = createApp();

const server = app.listen(env.BACKEND_PORT, () => {
  process.stdout.write(
    JSON.stringify({ ts: new Date().toISOString(), level: "info", msg: "SecondBoot API listening", port: env.BACKEND_PORT, env: env.NODE_ENV }) + "\n",
  );
});

let shuttingDown = false;
async function gracefulShutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  process.stdout.write(JSON.stringify({ ts: new Date().toISOString(), level: "info", msg: "Graceful shutdown started", signal }) + "\n");
  const closeTimer = setTimeout(() => {
    process.stderr.write(JSON.stringify({ ts: new Date().toISOString(), level: "error", msg: "Shutdown timed out, forcing exit" }) + "\n");
    process.exit(1);
  }, 10_000);
  closeTimer.unref();
  try {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeQueue();
    await disconnectPrisma();
  } finally {
    clearTimeout(closeTimer);
    process.exit(0);
  }
}

process.on("SIGTERM", () => void gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => void gracefulShutdown("SIGINT"));
