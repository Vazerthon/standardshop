import { expect, test } from "./support/test";
import { daysAgo, NOW, seedListEntry, seedPurchases, seedTemplate } from "./support/seed";

test("says when nothing has been bought", async ({ device, server }) => {
  seedListEntry(server, "milk");
  await device.login();
  await device.follow("Shopping History");
  await expect(device.page.getByText("Nothing bought yet.")).toBeVisible();
});

test("shows how often, how recently and how many of an item you buy", async ({ device, server }) => {
  seedPurchases(server, "milk", [daysAgo(16), daysAgo(9), daysAgo(2)], 2);
  seedPurchases(server, "daily paper", [daysAgo(1), NOW]);
  seedPurchases(server, "salt", [daysAgo(30)]);
  await device.login();
  await device.follow("Shopping History");
  const { page } = device;

  await expect(device.historyRow("milk")).toHaveText("milk - bought 3 times, most recently 2 days ago");
  await expect(device.historyRow("salt")).toHaveText("salt - bought 1 time, most recently about 1 month ago");

  await device.historyRow("milk").click();
  await expect(page.getByText("Typically bought every: 7 days")).toBeVisible();
  await expect(page.getByText("Typical quantity: 2")).toBeVisible();

  await device.historyRow("daily paper").click();
  await expect(page.getByText("Typically bought every: 1 day", { exact: true })).toBeVisible();
});

test("renames an item everywhere", async ({ device, server }) => {
  seedPurchases(server, "bannana", [NOW]);
  seedListEntry(server, "bannana");
  await device.login();
  await device.follow("Shopping History");
  await device.rename("bannana", " Banana ");
  await expect(device.historyRow("banana")).toBeVisible();
  await expect(device.historyRow("bannana")).toBeHidden();

  await device.follow("Shopping List");
  await device.expectRows(["banana"]);

  // The new name must find the same item, and the old one must be free again
  await device.add("banana", "bannana");
  await device.expectRows(["banana", "banana", "bannana"]);
  expect(server.record("items", { name: "banana" }).links.shopListItems).toHaveLength(3);
  expect(server.record("items", { name: "bannana" }).links.shopListItems).toHaveLength(1);
});

test("allows spaces and capitals while typing a new name", async ({ device, server }) => {
  seedPurchases(server, "oil", [NOW]);
  await device.login();
  await device.follow("Shopping History");
  await device.historyRow("oil").click();
  const save = device.page.getByRole("button", { name: "Save name" });

  await device.renameBox.fill("");
  await expect(save).toBeDisabled();
  await device.renameBox.pressSequentially(" OIL ");
  await expect(save).toBeDisabled();
  await device.renameBox.fill("");
  await device.renameBox.pressSequentially("Olive oil");
  await expect(device.renameBox).toHaveValue("Olive oil");
  await save.click();
  await expect(device.historyRow("olive oil")).toBeVisible();
});

test("renaming to an existing name merges the two items", async ({ device, server }) => {
  seedPurchases(server, "banana", [daysAgo(7)]);
  seedPurchases(server, "bannana", [NOW]);
  seedListEntry(server, "bannana");
  seedTemplate(server, "Weekly", { bannana: 1 });
  await device.login();
  await device.follow("Shopping History");
  await device.rename("bannana", "banana");

  await expect(device.historyRow("banana")).toContainText("bought 2 times");
  await expect(device.historyRow("bannana")).toBeHidden();
  const { links } = server.record("items", { name: "banana" });
  expect(links.shopListItems).toHaveLength(3);
  expect(links.templateItems).toHaveLength(1);

  await device.follow("Shopping List");
  await device.expectRows(["banana"]);
  await device.type("ban");
  await expect(device.suggestions).toHaveText(["banana"]);
});
