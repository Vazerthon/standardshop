import { randomUUID } from "node:crypto";
import { expect, test } from "./support/test";
import { minutesAfterNow, seedListEntry, seedTemplate } from "./support/seed";

const invalid = "Invalid template ID";

test("creates a template and fills it with items", async ({ device, server }) => {
  const { page } = device;
  await device.login();
  await device.follow("Manage templates");
  await expect(page.getByText("No templates created yet.")).toBeVisible();
  await page.getByPlaceholder("Add template").fill("Weekly Shop");
  await page.getByRole("button", { name: "Add template" }).click();

  await page.getByRole("link", { name: "Edit template" }).click();
  await expect(page.getByText("Weekly Shop template")).toBeVisible();
  await device.add("Tea", "jam", "bread");
  await device.row("tea").getByRole("button", { name: "increment value" }).click();
  await expect(device.row("tea")).toContainText("2");
  await device.delete("bread");
  await device.expectRows(["tea", "jam"]);

  expect(server.record("templates", { name: "Weekly Shop" }).links.templateItems).toHaveLength(3);
  expect(server.record("items", { name: "tea" }).links.templateItems).toHaveLength(1);
});

test("adds a whole template to the end of the shopping list", async ({ device, server }) => {
  seedListEntry(server, "milk");
  seedTemplate(server, "Weekly", { tea: 2, jam: 1, milk: 1 });
  await device.login();
  await device.openMenu();
  await device.menu.getByRole("button", { name: "Insert template into shopping list" }).click();
  await device.closeMenu();
  await device.expectRows(["milk", "tea", "jam", "milk"]);
  await expect(device.row("tea")).toContainText("2");
  expect(server.records("items")).toHaveLength(3);
});

test("opens a template from the menu", async ({ device, server }) => {
  seedTemplate(server, "Weekly", { tea: 1 });
  await device.login();
  await device.openMenu();
  await expect(device.menu.getByText("Items (1)")).toBeVisible();
  await device.menu.getByRole("heading", { name: "Weekly" }).click();
  await device.closeMenu();
  await expect(device.page.getByText("Weekly template")).toBeVisible();
  await device.expectRows(["tea"]);
});

test("opens a template for editing without reloading the app", async ({ device, server }) => {
  seedTemplate(server, "Weekly");
  await device.login();
  await device.follow("Manage templates");
  let reloads = 0;
  device.page.on("load", () => reloads++);
  await device.page.getByRole("link", { name: "Edit template" }).click();
  await expect(device.page.getByText("Weekly template")).toBeVisible();
  expect(reloads).toBe(0);
});

test("deletes templates and their items, recording when", async ({ device, server }) => {
  const id = seedTemplate(server, "Weekly", { tea: 1 });
  await device.login();
  await device.open(`template/${id}`);
  await device.expectRows(["tea"]);

  await device.setTime(minutesAfterNow(60));
  await device.delete("tea");
  await device.expectRows([]);
  await expect.poll(() => server.records("templateItems")[0].deletedAt)
    .toBe(minutesAfterNow(60).toISOString());

  await device.follow("Manage templates");
  await expect(device.page.getByText("Items (0)")).toBeVisible();
  await device.setTime(minutesAfterNow(120));
  await device.page.getByRole("button", { name: "Delete template" }).click();
  await expect(device.page.getByText("No templates created yet.")).toBeVisible();
  await expect.poll(() => server.record("templates", { id }).deletedAt)
    .toBe(minutesAfterNow(120).toISOString());
});

test("explains when a template doesn't exist", async ({ device, server }) => {
  const id = seedTemplate(server, "Weekly");
  await device.login();
  for (const missing of [randomUUID(), "nonsense"]) {
    await device.open(`template/${missing}`);
    await expect(device.page.getByText(invalid)).toBeVisible();
  }
  await device.open(`template/${id}`);
  await expect(device.page.getByText("Weekly template")).toBeVisible();
});

test("copes with another device deleting the template you have open", async ({ device, newDevice, server }) => {
  const id = seedTemplate(server, "Weekly", { tea: 1 });
  const other = await newDevice();
  await device.login();
  await device.open(`template/${id}`);
  await device.expectRows(["tea"]);

  await other.login();
  await other.follow("Manage templates");
  await other.page.getByRole("button", { name: "Delete template" }).click();
  await expect(device.page.getByText(invalid)).toBeVisible();
  await expect(device.page.getByRole("button", { name: "Open drawer" })).toBeVisible();
});
