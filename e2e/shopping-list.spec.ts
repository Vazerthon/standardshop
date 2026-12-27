import { expect, test } from "./support/test";
import { minutesAfterNow, NOW, seedListEntry } from "./support/seed";

const checkedItems = /^Checked Items/;

test("adds items to the end of the list", async ({ device }) => {
  await device.login();
  await expect(device.page.getByText("No items to display.")).toBeVisible();
  await device.add("milk", "bread", "olive oil");
  await device.expectRows(["milk", "bread", "olive oil"]);

  await device.page.reload();
  await device.expectRows(["milk", "bread", "olive oil"]);
});

test("stays ready to type after adding the very first item", async ({ device, server }) => {
  await device.login();
  await device.addBox.fill("milk");
  await device.addBox.press("Enter");
  await device.expectRows(["milk"]);
  await expect.poll(() => server.records("items")).toHaveLength(1);

  // Typed at whatever has focus, as a person would
  await device.page.keyboard.type("bread");
  await expect(device.addBox).toHaveValue("bread");
});

test("won't add a blank item", async ({ device }) => {
  await device.login();
  await expect(device.addButton).toBeDisabled();
  await device.addBox.fill("   ");
  await expect(device.addButton).toBeDisabled();
});

test("treats names as the same whatever their capitals and spacing", async ({ device, server }) => {
  await device.login();
  await device.add("milk", "Milk", "  MILK ", "Olive   Oil");
  await device.expectRows(["milk", "milk", "milk", "olive oil"]);

  expect(server.records("items")).toHaveLength(2);
  const milk = server.record("items", { name: "milk" });
  expect(milk.nameAndUserId).toBe(`milk:${server.user.id}`);
  expect(milk.links.shopListItems).toHaveLength(3);
});

test("adds a known item without making a second one", async ({ device, server }) => {
  seedListEntry(server, "milk", { checkedAt: NOW, deletedAt: NOW });
  await device.login();
  await device.add("milk");
  await device.expectRows(["milk"]);
  expect(server.record("items", { name: "milk" }).links.shopListItems).toHaveLength(2);
});

test("changes quantities, but not below one", async ({ device, server }) => {
  const id = seedListEntry(server, "milk");
  await device.login();
  const row = device.row("milk");
  const more = row.getByRole("button", { name: "increment value" });
  const less = row.getByRole("button", { name: "decrease value" });

  await expect(less).toBeDisabled();
  await more.click();
  await expect(row).toContainText("2");
  await more.click();
  await expect(row).toContainText("3");
  await less.click();
  await expect(row).toContainText("2");
  await expect.poll(() => server.record("shopListItems", { id }).quantity).toBe(2);
});

test("reorders items by dragging", async ({ device, server }) => {
  ["milk", "bread", "eggs"].forEach((name) => seedListEntry(server, name));
  await device.login();
  await device.expectRows(["milk", "bread", "eggs"]);

  const { mouse } = device.page;
  const from = (await device.page.getByRole("button", { name: "Reorder eggs" }).boundingBox())!;
  const to = (await device.page.getByRole("button", { name: "Reorder milk" }).boundingBox())!;
  await mouse.move(from.x + 5, from.y + 5);
  await mouse.down();
  await mouse.move(from.x + 5, from.y - 20, { steps: 5 });
  await mouse.move(to.x + 5, to.y + 2, { steps: 10 });
  await mouse.up();
  await device.expectRows(["eggs", "milk", "bread"]);

  await device.page.reload();
  await device.expectRows(["eggs", "milk", "bread"]);
});

test("ticks items off and brings them back", async ({ device, server }) => {
  ["milk", "bread"].forEach((name) => seedListEntry(server, name));
  await device.login();
  await device.tick("bread");
  await device.expectRows(["milk"]);

  await device.page.getByRole("button", { name: "Checked Items (1)" }).click();
  await expect(device.tickBox("bread")).toBeChecked();
  await device.tick("bread");
  await device.expectRows(["milk", "bread"]);
  await expect(device.page.getByRole("button", { name: checkedItems })).toBeHidden();
});

test("deletes an item from the list, but not from the database", async ({ device, server }) => {
  const id = seedListEntry(server, "milk");
  seedListEntry(server, "bread");
  await device.login();
  await device.delete("milk");
  await device.expectRows(["bread"]);
  await expect.poll(() => server.record("shopListItems", { id }).deletedAt).toBeTruthy();
});

test("clears ticked items together, keeping them as history", async ({ device, server }) => {
  seedListEntry(server, "milk");
  seedListEntry(server, "bread", { checkedAt: NOW });
  seedListEntry(server, "eggs", { checkedAt: NOW });
  await device.login();
  await device.page.getByRole("button", { name: "Checked Items (2)" }).click();
  await device.page.getByRole("button", { name: "Delete all checked items" }).click();
  await expect(device.page.getByRole("button", { name: checkedItems })).toBeHidden();
  await device.expectRows(["milk"]);

  await device.follow("Shopping History");
  await expect(device.historyRow("bread")).toBeVisible();
  await expect(device.historyRow("eggs")).toBeVisible();
});

test("locking leaves a simple list to tick off", async ({ device, server }) => {
  ["milk", "bread"].forEach((name) => seedListEntry(server, name, { quantity: 3 }));
  await device.login();
  const { page } = device;
  const controls = page.getByRole("button", { name: /^(Delete|Reorder|increment|decrease) / });
  await expect(controls).toHaveCount(8);

  await page.locator("label", { has: device.lockSwitch }).click();
  await expect(controls).toHaveCount(0);
  await expect(device.row("milk")).toContainText("x3");
  await device.tick("milk");
  await device.expectRows(["bread"]);

  await page.locator("label", { has: device.lockSwitch }).click();
  await expect(controls.first()).toBeVisible();
});

test("records when things happened, not when the page last changed", async ({ device, server }) => {
  const milk = seedListEntry(server, "milk");
  const bread = seedListEntry(server, "bread");
  const eggs = seedListEntry(server, "eggs", { checkedAt: NOW });
  await device.login();
  await device.page.getByRole("button", { name: checkedItems }).click();

  // The page sits open while time passes before each tap
  await device.setTime(minutesAfterNow(60));
  await device.page.getByRole("button", { name: "Delete all checked items" }).click();
  await expect.poll(() => server.record("shopListItems", { id: eggs }).deletedAt)
    .toBe(minutesAfterNow(60).toISOString());

  await device.setTime(minutesAfterNow(120));
  await device.tick("milk");
  await expect.poll(() => server.record("shopListItems", { id: milk }).checkedAt)
    .toBe(minutesAfterNow(120).toISOString());

  await device.setTime(minutesAfterNow(180));
  await device.delete("bread");
  await expect.poll(() => server.record("shopListItems", { id: bread }).deletedAt)
    .toBe(minutesAfterNow(180).toISOString());
});
