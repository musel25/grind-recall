import { test, expect } from "./fixtures";

test("the beginner plan saves a warm-up attempt to the learner's account", async ({
  page,
}) => {
  await page.goto("./");
  await page
    .getByRole("button", { name: "New here? Create an account" })
    .click();
  await page.getByLabel("Email", { exact: true }).fill("beginner@example.com");
  await page
    .getByLabel("Password", { exact: true })
    .fill("beginner-test-password");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await page.getByRole("button", { name: "Start Grind 75 Beginner" }).click();

  const progress = page.getByRole("region", { name: "Study progress" });
  await expect(progress).toContainText("0 of 89 practiced");
  await page.getByRole("button", { name: /Square Function.*Practice/ }).click();
  await expect(
    page.getByRole("link", { name: "Open on Cojudge" }),
  ).toHaveAttribute(
    "href",
    "https://cojudge.musel.dev/problems/pns-09-square-function",
  );
  await page.getByRole("button", { name: "Close practice" }).click();
  await page
    .getByRole("button", { name: /Add Two Integers.*Practice/ })
    .click();
  await expect(
    page.getByRole("link", { name: "Open on LeetCode" }),
  ).toHaveAttribute("href", "https://leetcode.com/problems/add-two-integers/");
  await page.getByRole("button", { name: "Rate my attempt" }).click();
  await page.getByRole("button", { name: /^Again Needed help/ }).click();
  await expect(progress).toContainText("1 of 89 practiced");
  await expect
    .poll(async () =>
      page.evaluate(async () => {
        const response = await fetch("/api/grind/state", { cache: "no-store" });
        const { state } = await response.json();
        return [state?.settings.curriculum, state?.history[0]?.rating];
      }),
    )
    .toEqual(["grind-75-beginner", 1]);

  await page.reload();
  await expect(progress).toContainText("1 of 89 practiced");

  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "All problems" }).click();
  await page.getByRole("textbox", { name: "Search problems" }).fill("Two Sum");
  await page.getByRole("button", { name: /Two Sum.*Practice/ }).click();
  await expect(page.getByRole("dialog")).toContainText("45m solve + study");
  await page.getByRole("button", { name: "Rate my attempt" }).click();
  await page
    .getByRole("button", { name: /^Good Solved independently/ })
    .click();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await page.locator(".completed-list summary").click();
  await page.getByRole("button", { name: /Two Sum.*Good/ }).click();
  await expect(page.getByRole("dialog")).toContainText("23m review estimate");
});
