// Regression test for the live worker bug (29 Nov 2026 deploy): the daily
// reconcile job crashed on `prisma.paymentReconciliation.create()` because
// the raw-query SUM came back as a Decimal while the columns are BigInt.
// runReconciliation must coerce raw numerics to bigint and stay idempotent.
import { execSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "../src/lib/prisma";
import { runReconciliation } from "../src/jobs/index";

const TEST_DB = process.env.TEST_DATABASE_URL ?? "postgresql://secondboot:secondboot@localhost:5432/secondboot_test";

beforeAll(async () => {
  const env = { ...process.env, DATABASE_URL: TEST_DB };
  execSync("npx prisma migrate deploy", { cwd: process.cwd(), env, stdio: "pipe" });
  execSync("npx tsx prisma/seed.ts", { cwd: process.cwd(), env, stdio: "pipe" });
  // Keep the test isolated from earlier runs of this job.
  await prisma.paymentReconciliation.deleteMany({});
}, 120_000);

afterAll(async () => {
  await prisma.$disconnect();
});

describe("runReconciliation", () => {
  it("creates one row per provider with bigint totals, then skips on re-run", async () => {
    const first = await runReconciliation();
    expect(first.created).toBe(2);
    expect(first.skipped).toBe(0);

    const rows = await prisma.paymentReconciliation.findMany({ orderBy: { provider: "asc" } });
    expect(rows.map((r) => r.provider)).toEqual(["local", "sslcommerz"]);
    for (const row of rows) {
      expect(typeof row.providerTotalMinor).toBe("bigint");
      expect(typeof row.systemTotalMinor).toBe("bigint");
      expect(row.providerTotalMinor).toBe(BigInt(0));
      expect(row.systemTotalMinor).toBe(BigInt(0));
    }

    const second = await runReconciliation();
    expect(second.created).toBe(0);
    expect(second.skipped).toBe(2);
  }, 60_000);
});
