// Mutation audit — Phase C: POST /auth/change-password.
// The master prompt specs a security password change but no backend route
// existed; the /account/security form already posts here. Regression tests:
// anonymous 401, wrong current password 401, short new password 422,
// same-as-current 422, happy path 200 + old password stops working and the
// new one logs in. Run ONLY this file:
//   npx vitest run tests/change-password.test.ts
// It never migrates, seeds, or touches the shared owner account: it
// registers a fresh customer per run.
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const RUN = `${Date.now().toString(36).slice(-6)}${Math.random().toString(36).slice(2, 6)}`.toLowerCase();
const EMAIL = `pwchange-${RUN}@secondboot.test`;
const OLD_PASSWORD = "Customer123!";
const NEW_PASSWORD = "Customer456!";

class Client {
  private cookies = new Map<string, string>();
  csrf = "";
  private withPrefix(path: string): string {
    return path.startsWith("/health") ? path : `/api/v1${path}`;
  }
  private storeCookies(res: { headers: Record<string, unknown> }): void {
    const raw = res.headers["set-cookie"];
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    for (const c of list as string[]) {
      const [pair] = c.split(";");
      const [k, v] = (pair ?? "").split("=");
      if (k && v !== undefined) {
        this.cookies.set(k.trim(), v.trim());
        if (k.trim() === "sb_csrf") this.csrf = v.trim();
      }
    }
  }
  private cookieHeader(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  async get(path: string) {
    const res = await request(app).get(this.withPrefix(path)).set("Cookie", this.cookieHeader());
    this.storeCookies(res);
    return res;
  }
  async post(path: string, body: unknown) {
    const res = await request(app)
      .post(this.withPrefix(path))
      .set("Cookie", this.cookieHeader())
      .set("X-CSRF-Token", this.csrf)
      .send(body);
    this.storeCookies(res);
    return res;
  }
}

const phone = `017${String(10000000 + (Date.now() % 80000000)).padStart(8, "0")}`;

describe("POST /auth/change-password", () => {
  const anon = new Client();
  const me = new Client();

  beforeAll(async () => {
    await anon.get("/health/live");
    await me.get("/health/live"); // issues the sb_csrf cookie the register POST needs
    const reg = await me.post("/auth/register", {
      email: EMAIL,
      password: OLD_PASSWORD,
      fullName: "Password Change Test",
      phone,
    });
    expect(reg.status, JSON.stringify(reg.body)).toBe(201);
    const login = await me.post("/auth/login", { email: EMAIL, password: OLD_PASSWORD });
    expect(login.status, JSON.stringify(login.body)).toBe(200);
  });

  afterAll(async () => {
    // Nothing to clean up: the fixture customer is inert test data.
  });

  it("anonymous request is 401", async () => {
    const res = await anon.post("/auth/change-password", {
      currentPassword: OLD_PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    expect(res.status).toBe(401);
  });

  it("wrong current password is 401 and the old password still works", async () => {
    const res = await me.post("/auth/change-password", {
      currentPassword: "WrongPassword1!",
      newPassword: NEW_PASSWORD,
    });
    expect(res.status).toBe(401);
    const login = await me.post("/auth/login", { email: EMAIL, password: OLD_PASSWORD });
    expect(login.status).toBe(200);
  });

  it("new password shorter than 8 chars is 422", async () => {
    const res = await me.post("/auth/change-password", {
      currentPassword: OLD_PASSWORD,
      newPassword: "short",
    });
    expect(res.status).toBe(422);
  });

  it("new password equal to the current one is 422", async () => {
    const res = await me.post("/auth/change-password", {
      currentPassword: OLD_PASSWORD,
      newPassword: OLD_PASSWORD,
    });
    expect(res.status).toBe(422);
  });

  it("happy path: 200, old password stops working, new password logs in", async () => {
    const res = await me.post("/auth/change-password", {
      currentPassword: OLD_PASSWORD,
      newPassword: NEW_PASSWORD,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const fresh = new Client();
    await fresh.get("/health/live");
    const oldLogin = await fresh.post("/auth/login", { email: EMAIL, password: OLD_PASSWORD });
    expect(oldLogin.status).toBe(401);
    const newLogin = await fresh.post("/auth/login", { email: EMAIL, password: NEW_PASSWORD });
    expect(newLogin.status, JSON.stringify(newLogin.body)).toBe(200);
  });
});
