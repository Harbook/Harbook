import { test, expect } from "@playwright/test";

/**
 * CHANGE (ci): real smoke suite. "No tests found" exited 1 before — these
 * assert the three things every deploy must guarantee: the health endpoint,
 * the localized homepage, and the public timeline.
 */

test("health endpoint responds 200", async ({ request }) => {
  const res = await request.get("/api/v1/health");
  expect(res.ok()).toBeTruthy();
});

test("homepage renders with a locale prefix", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("body")).toBeVisible();
  await expect(page).toHaveURL(/\/(en|ar)(\/|$)/);
  await expect(page).toHaveTitle(/Harbook/i);
});

test("public posts timeline loads", async ({ page }) => {
  await page.goto("/en/posts");
  await expect(page.locator("h1").first()).toBeVisible();
});
