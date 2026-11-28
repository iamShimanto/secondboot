import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";

// Prisma 7 requires a driver adapter at runtime. The URL still comes from
// prisma.config.ts for migrations; the adapter carries it for queries.
function createPool(connectionString: string | undefined): Pool {
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  return new Pool({ connectionString, max: 10 });
}

function createClient(): PrismaClient {
  const pool = createPool(process.env.DATABASE_URL);
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

declare global {
  // eslint-disable-next-line no-var
  var __secondbootPrisma: PrismaClient | undefined;
}

export const prisma: PrismaClient =
  globalThis.__secondbootPrisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.__secondbootPrisma = prisma;
}

export async function disconnectPrisma(): Promise<void> {
  await prisma.$disconnect();
}
