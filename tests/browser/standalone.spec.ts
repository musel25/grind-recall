import { test, expect } from "./fixtures";

test("opens at the site root, links to Timer, and can sign out", async ({
  page,
}) => {
  await page.goto("/");
  expect(new URL(page.url()).pathname).toBe("/");
  await expect(
    page.getByRole("link", { name: "Grind Recall" }),
  ).toHaveAttribute("href", "/");

  const registration = await page.request.post("/api/grind/register", {
    data: {
      email: "standalone@example.com",
      password: "test-password-123",
    },
  });
  expect(registration.status()).toBe(201);
  await page.reload();
  await page.getByRole("button", { name: "Start from problem one" }).click();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(
    page.getByRole("link", { name: "Back to Timer" }),
  ).toHaveAttribute("href", "https://timer.musel.dev/week");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Account", exact: true }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
  expect((await page.request.get("/api/grind/account")).status()).toBe(401);
});
