import { expect, test } from "./support/test";
import { seedListEntry, seedTask, seedTemplate, daysAgo } from "./support/seed";

test("changes appear on other devices straight away", async ({ device, newDevice, server }) => {
  seedListEntry(server, "milk");
  const other = await newDevice();
  await device.login();
  await other.login();

  await other.add("eggs");
  await device.expectRows(["milk", "eggs"]);
  await device.tick("milk");
  await other.expectRows(["eggs"]);
});

test("changes made offline are sent when back online", async ({ device, newDevice, server }) => {
  seedListEntry(server, "milk");
  seedListEntry(server, "bread");
  seedTask(server, "bins", { frequency: 7, completed: [daysAgo(9)] });
  const other = await newDevice();
  await device.login();
  await device.follow("Tasks");
  await device.expectRows(["bins"]);
  await device.follow("Shopping List");
  await other.login();

  await device.goOffline();
  await device.add("eggs");
  await device.tick("milk");
  await device.expectRows(["bread", "eggs"]);
  await device.follow("Tasks");
  await device.tick("bins");
  await expect(device.page.getByText("No tasks found.")).toBeVisible();
  await device.openMenu();
  await expect(device.menu.getByText("connected", { exact: true })).toBeHidden();
  await device.closeMenu();

  // Meanwhile, another device carries on
  await other.add("jam");
  await other.expectRows(["milk", "bread", "jam"]);

  await device.goOnline();
  await expect.poll(() => server.records("taskCompletions")).toHaveLength(2);
  await expect(other.row("eggs")).toBeVisible();
  await expect(other.row("milk")).toBeHidden();
  await device.follow("Shopping List");
  await expect(device.row("jam")).toBeVisible();
  await expect(device.row("eggs")).toBeVisible();
});

test("brand-new items show their names while offline", async ({ device, server }) => {
  seedTemplate(server, "Weekly");
  await device.login();
  await device.follow("Manage templates");
  await device.page.getByRole("link", { name: "Edit template" }).click();
  await expect(device.page.getByText("Weekly template")).toBeVisible();

  await device.goOffline();
  await device.add("Jam");
  await device.expectRows(["jam"]);
  await device.follow("Shopping List");
  await device.add("Eggs");
  await device.openMenu();
  await device.menu.getByRole("button", { name: "Insert template into shopping list" }).click();
  await device.closeMenu();
  await device.expectRows(["eggs", "jam"]);
  await device.tick("eggs");
  await device.page.getByRole("button", { name: "Checked Items (1)" }).click();
  await expect(device.row("eggs")).toBeVisible();

  await device.goOnline();
  await expect.poll(() => server.records("shopListItems")).toHaveLength(2);
  expect(server.record("items", { name: "jam" }).links).toMatchObject({
    shopListItems: [expect.any(String)],
    templateItems: [expect.any(String)],
  });
  await device.expectRows(["jam"]);
});

test("the same new item added offline on two devices becomes one item", async ({ device, newDevice, server }) => {
  const other = await newDevice();
  await device.login();
  await other.login();
  await device.goOffline();
  await other.goOffline();
  await device.add("eggs");
  await other.add("Eggs");

  await device.goOnline();
  await other.goOnline();
  await expect.poll(() => server.records("shopListItems")).toHaveLength(2);
  expect(server.record("items", { name: "eggs" }).links.shopListItems).toHaveLength(2);
  await device.expectRows(["eggs", "eggs"]);
  await other.expectRows(["eggs", "eggs"]);
});
