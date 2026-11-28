import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globals: false,
    hookTimeout: 30000,
    testTimeout: 30000,
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    env: {
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://secondboot:secondboot_dev_pw@localhost:5432/secondboot_test",
      TEST_DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://secondboot:secondboot_dev_pw@localhost:5432/secondboot_test",
      NODE_ENV: "test",
      SESSION_SECRET: "test-session-secret-0123456789abcdef",
      CSRF_SECRET: "test-csrf-secret-0123456789abcdef",
      MFA_ENCRYPTION_KEY: "test-mfa-key-32-chars-exactly!!",
      REDIS_URL: "redis://localhost:6379",
    },
  },
});
