import { test, expect } from "@playwright/test";

test("the landing story works without motion or booking requests", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const actions: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/demo")) actions.push(req.url());
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Private payments",
  );
  await page.getByRole("link", { name: "How it works" }).last().click();
  await page.getByRole("button", { name: /Approve the refund/ }).click();
  await expect(page.getByRole("status")).toContainText("Refund sent");
  await page.getByText("Is this real money?").click();
  await expect(page.getByText(/local simulation with/)).toBeVisible();
  expect(actions).toHaveLength(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("link", { name: "Open app" }).last().focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible({timeout:2500});
  await expect(page.getByLabel('Workshop name')).toHaveCount(0);
  for (const role of ['customer', 'merchant']) {
    const trigger = page.getByRole('button', { name: `Sign up as ${role}` });
    await expect(trigger).toBeInViewport();
    await trigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: `Sign up as ${role}` })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  }
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Sign in as customer' }).click();
  await expect(page.getByRole('dialog', { name: 'Sign in as customer' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole("link", { name: "Return Pair home" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("same-page role links update the open app", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByRole("button", { name: "Buyer" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.goto("/demo#merchant");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Workshop bookings",
  );
  await page.goBack();
  await expect(page.getByRole("button", { name: "Buyer" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("landing animation pause, media and demo entry", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("video").first()).toHaveJSProperty("muted", true);
  await expect(page.locator("video").first()).toHaveJSProperty("paused", false);
  await page.getByRole("button", { name: "Pause motion" }).click();
  await expect(page.locator("video").first()).toHaveJSProperty("paused", true);
  await page.getByRole("button", { name: "Play motion" }).click();
  const story = page.locator('#how');
  for (const name of [/Approve the refund/, /Check the return/, /Pair at checkout/]) {
    await story.getByRole('button', { name }).click();
  }
  await expect(story.getByRole('status')).toContainText('Payment paired');
  await page.getByRole("link", { name: "Try the demo" }).click();
  await expect(page).toHaveURL(/\/demo$/);
});
test("Halo concept has navigable sections and explains wallet availability", async ({
  page,
}) => {
  await page.goto("/halo");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Your Wealth",
  );
  await expect(page.locator("video").first()).toHaveCSS("object-fit", "cover");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.getByRole("button", { name: "Open Wallet" }).click();
  await expect(page.getByRole("dialog")).toContainText("Design preview");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).not.toBeVisible();
});

test('a reduced-motion visit can open the organizer directly from the hero', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const entry = page.getByRole('link', { name: 'Create a booking link' });
  await expect(entry).toBeInViewport();
  await expect(page.locator('video').first()).toHaveJSProperty('paused', true);
  await entry.click();
  await expect(page).toHaveURL(/\/app\/merchant$/);
  const pass = page.getByRole('article', { name: 'Workshop ticket' });
  await page.getByLabel('Workshop name').fill('Printmaking in the park');
  await expect(pass).toContainText('Printmaking in the park');
  await expect(pass).toContainText('0.005 tBNB');
  await expect(page.getByText(/Payments paused/)).toBeVisible();
  await expect(page.locator('video').first()).toHaveJSProperty('paused', true);
  await page.getByRole('button', { name: 'Play motion' }).click();
  await page.getByRole('button', { name: 'Pause motion' }).click();
  await expect(page.locator('video').first()).toHaveJSProperty('paused', true);
});
