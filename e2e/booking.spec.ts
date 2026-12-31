import { test, expect } from "@playwright/test";

test("workshop checkout, interrupted refund and buyer sync", async ({
  page,
}) => {
  if (page.viewportSize()!.width > 900)
    await page.setViewportSize({ width: 1224, height: 622 });
  await page.goto("/");
  await page.getByRole("link", { name: "Try the demo" }).first().click();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByText("Local simulation")).toBeVisible();
  // First /api/demo hit on a cold production server can take >5s (route chunk load).
  await expect(page.getByRole("article").first()).toBeVisible({ timeout: 30000 });
  const fresh = page.getByRole("button", { name: "New booking" });
  if (await fresh.isVisible()) await fresh.click();
  await expect(page.getByText("Book as Bob")).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Demo progress" }).getByText("Pay"),
  ).toBeVisible();
  const pay = page.getByRole("button", { name: "Pay 0.005 tBNB" });
  await expect(pay).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Walkthrough" }).click();
  const guide = page.getByRole("dialog");
  await expect(guide).toContainText("Pay as Bob");
  await guide.getByRole("button", { name: "Next" }).click();
  await expect(guide).toContainText("Refund as the studio");
  await guide.getByRole("button", { name: "Next" }).click();
  await expect(guide).toContainText("Check the refund");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Walkthrough" })).toBeFocused();
  await expect(
    page.getByText("Payment request", { exact: true }),
  ).not.toBeVisible();
  await page.getByText("Request details", { exact: true }).click();
  await expect(
    page.getByText("Payment request", { exact: true }),
  ).toBeVisible();
  await page.getByText("Request details", { exact: true }).click();
  await pay.click();
  await expect(page.getByText("Booking confirmed")).toBeVisible();
  await page
    .getByRole("button", { name: "Switch to merchant", exact: true })
    .click();
  await expect(page.getByText("Refund Bob’s booking")).toBeVisible();
  await page.getByRole("button", { name: "Cancel & refund" }).first().click();
  await page.getByLabel("Simulate lost confirmation").check();
  await page.getByRole("button", { name: "Approve refund" }).click();
  await expect(page.getByText("Checking refund").first()).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.reload();
  await page.getByRole("button", { name: "Check status" }).first().click();
  await expect(page.getByText("Refund sent").first()).toBeVisible();
  await page.getByRole("button", { name: "Return to Bob" }).click();
  await page.getByRole("button", { name: "Sync refund" }).click();
  await expect(
    page.getByRole("heading", { name: "Refund received" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Alice" }).click();
  await expect(page.getByText("Booking confirmed")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
});
test("short phone: guided checkout and normal refund stay on the same booking", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/demo");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(
    page.getByRole("article", { name: "Workshop ticket" }),
  ).toBeVisible({ timeout: 30000 });
  if (await button("New booking").isVisible())
    await button("New booking").click();
  await expect(button("Pay 0.005 tBNB")).toBeInViewport({ ratio: 1 });
  const ticket = page.getByRole("article", { name: "Workshop ticket" });
  const booking = await ticket.locator("code").innerText();
  await button("Pay 0.005 tBNB").click();
  await button("Switch to merchant").click();
  await expect(button("Cancel & refund")).toBeInViewport({ ratio: 1 });
  await button("Cancel & refund").click();
  await expect(page.getByRole("dialog")).toContainText(booking);
  await page.keyboard.press("Escape");
  await expect(button("Cancel & refund")).toBeFocused();
  await button("Cancel & refund").click();
  await button("Approve refund").click();
  await button("Return to Bob").click();
  await button("Sync refund").click();
  await expect(
    page.getByRole("heading", { name: "Refund received" }),
  ).toBeVisible();
  await expect(ticket).toContainText(booking);
  await expect(
    page.getByRole("img", { name: "Fieldwork Studio to Bob" }),
  ).toBeVisible();
});
