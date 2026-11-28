import express, { type Application, type Request, type Response } from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { bigintReplacer } from "./lib/http";
import { csrfIssue, csrfVerify } from "./middleware/csrf";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { authenticate, logger, requestId } from "./middleware/auth";
import { getRedisConnection } from "./queue";
import { mountRouters } from "./routes";

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)),
  ]);
}

export function createApp(): Application {
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: env.APP_URL, credentials: true }));
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use(requestId);
  app.use(logger);
  app.use(authenticate); // attaches req.userId/permissions when a valid session cookie is present; never throws
  app.use(csrfIssue);
  app.use(csrfVerify); // double-submit; GET/health/webhooks/HMAC file URLs exempt (see middleware)

  // JSON replacer: BigInt (money in paisa) serialises as a string.
  app.use((req: Request, res: Response, next: express.NextFunction) => {
    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => originalJson(JSON.parse(JSON.stringify(body, bigintReplacer)))) as typeof res.json;
    next();
  });

  // Rate limits.
  const globalLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 600, standardHeaders: "draft-7", legacyHeaders: false });
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    // Tests hammer auth from one IP (register+login per test + owner MFA flow);
    // keep the strict production limit, relax only under NODE_ENV=test.
    limit: env.NODE_ENV === "test" ? 1000 : 20,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    // GET /me is an authenticated read the frontend calls on (nearly) every page
    // load — putting it under the 20/15min brute-force budget locked real users
    // out of their own session after ~20 navigations (fixed 2026-11-28, manual
    // crawl: /me 429'd mid-flow and the login page then showed the generic
    // "incorrect password" for a rate limit). Credential-guessing endpoints
    // (login/register/forgot/reset) stay limited; /me is covered by the
    // global 600/15min limiter instead.
    skip: (req) => req.method === "GET" && req.path === "/me",
  });
  const checkoutLimiter = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false });
  const trackingLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false });
  app.use(globalLimiter);
  app.use("/api/v1/auth", authLimiter);
  app.use("/api/v1/orders/checkout", checkoutLimiter);
  app.use("/api/v1/orders/track", trackingLimiter);

  // Health.
  app.get("/health/live", (_req: Request, res: Response) => {
    res.status(200).json({ status: "ok" });
  });
  app.get("/health/ready", async (_req: Request, res: Response) => {
    const checks: Record<string, string> = {};
    try {
      await withTimeout(prisma.$queryRaw`SELECT 1`, 2000, "database");
      checks.db = "ok";
    } catch {
      checks.db = "fail";
    }
    try {
      const pong = await withTimeout(getRedisConnection().ping(), 2000, "redis");
      checks.redis = pong === "PONG" ? "ok" : "fail";
    } catch {
      checks.redis = "fail";
    }
    const ready = checks.db === "ok" && checks.redis === "ok";
    res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "not_ready", checks });
  });

  mountRouters(app);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const app = createApp();
export default app;
