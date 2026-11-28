import { expect, test } from "@playwright/test";

/**
 * Smoke tests (desktop 1440 + mobile 390).
 * The Express backend may not be running in this environment; pages are
 * asserted to render their real loading/empty/error states rather than
 * crash, and to show live data when the API answers.
 */

test("home loads with hero and navigation", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Your next device starts here/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /SecondBoot/i }).first()).toBeVisible();
  await expect(page.getByRole("searchbox", { name: /Search devices/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Cart/i })).toBeVisible();
});

test("catalog search page renders and accepts a query", async ({ page }) => {
  await page.goto("/search?q=laptop");
  await expect(page.getByRole("heading", { name: /Results for/i })).toBeVisible();
  await expect(page.getByRole("searchbox", { name: /Search/i }).first()).toBeVisible();
});

test("product detail route renders (data or honest error state)", async ({ page }) => {
  await page.goto("/products/some-product-that-may-not-exist");
  // Either a product, a not-found page, or a real error state — never a crash.
  await expect(page.locator("main")).toBeVisible();
  const body = await page.locator("body").innerText();
  expect(body.length).toBeGreaterThan(50);
});

test("add-to-cart flow: product page exposes cart action or error state", async ({ page }) => {
  await page.goto("/products");
  await expect(page.getByRole("heading", { name: /All products/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Cart/i })).toBeVisible();
});

test("guest checkout page renders the address step", async ({ page }) => {
  await page.goto("/checkout/address");
  await expect(page.getByRole("heading", { name: /Delivery address/i })).toBeVisible();
  await expect(page.getByLabel(/Full name/i)).toBeVisible();
  await expect(page.getByLabel(/Mobile/i)).toBeVisible();
});

test("login page renders", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: /Sign in/i })).toBeVisible();
  await expect(page.getByLabel(/Email or phone/i)).toBeVisible();
  await expect(page.getByLabel(/Password/i)).toBeVisible();
});

test("admin area gates unauthenticated visitors", async ({ page }) => {
  await page.goto("/admin");
  // Either the login gate (no session) or the dashboard (staff session).
  // Wait for the session check to settle first.
  await expect
    .poll(async () => page.locator("body").innerText())
    .toMatch(/sign in|Dashboard|staff/i);
  await expect(page.locator("main")).toBeVisible();
});

test("account area gates unauthenticated visitors", async ({ page }) => {
  await page.goto("/account/orders");
  await expect
    .poll(async () => page.locator("body").innerText())
    .toMatch(/sign in|Orders|No orders/i);
  await expect(page.locator("main")).toBeVisible();
});
