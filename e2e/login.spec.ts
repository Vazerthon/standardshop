import { expect, test } from "./support/test";
import { FakeInstant } from "./support/fakeInstant";
import { seedListEntry } from "./support/seed";

test("logs in with an emailed code and stays logged in", async ({ device, server }) => {
  seedListEntry(server, "milk");
  await device.login();
  await device.expectRows(["milk"]);

  await device.page.reload();
  await device.expectRows(["milk"]);
});

test("explains a wrong code and lets you try again", async ({ device }) => {
  const { page } = device;
  await device.open("");
  await page.getByLabel("Email").fill("test@example.com");
  await page.getByRole("button", { name: "Send Magic Code" }).click();
  await expect(page.getByText("Check your email for the magic code!")).toBeVisible();

  await page.getByLabel("Magic code").fill("000000");
  await page.getByRole("button", { name: "Verify Magic Code" }).click();
  await expect(page.getByText("Error verifying magic code. Please try again.")).toBeVisible();

  await page.getByLabel("Magic code").fill(FakeInstant.MAGIC_CODE);
  await page.getByRole("button", { name: "Verify Magic Code" }).click();
  await expect(page.getByRole("heading", { name: "Shopping list" })).toBeVisible();
});

test("explains when the code can't be sent", async ({ device, server }) => {
  const { page } = device;
  server.failMagicCodes = true;
  await device.open("");
  await page.getByLabel("Email").fill("test@example.com");
  await page.getByRole("button", { name: "Send Magic Code" }).click();
  await expect(page.getByText("Error signing in. Please try again.")).toBeVisible();
  await expect(page.getByLabel("Magic code")).toBeHidden();
});

test("signs out", async ({ device, server }) => {
  seedListEntry(server, "milk");
  await device.login();
  await device.openMenu();
  await expect(device.menu.getByText("connected", { exact: true })).toBeVisible();
  await device.menu.getByRole("button", { name: "Sign Out" }).click();
  await expect(device.page.getByLabel("Email")).toBeVisible();

  await device.page.reload();
  await expect(device.page.getByLabel("Email")).toBeVisible();
  await expect(device.row("milk")).toBeHidden();
});
