import { expect, test } from "./support/test";
import { NOW, seedListEntry, seedPurchases } from "./support/seed";

test("suggests known items containing what you type", async ({ device, server }) => {
  seedPurchases(server, "milk", [NOW]);
  seedPurchases(server, "oat milk", [NOW]);
  seedPurchases(server, "bread", [NOW]);
  await device.login();

  await device.type("MILK");
  await expect(device.suggestions).toHaveText(["milk", "oat milk"]);
  await device.type("zzz");
  await expect(device.suggestions).toHaveCount(0);
});

test("adds a suggestion by tapping it", async ({ device, server }) => {
  seedPurchases(server, "milk", [NOW]);
  await device.login();
  await device.type("mi");
  await device.suggestions.getByText("milk").click();
  await expect(device.addBox).toHaveValue("milk");
  await device.addButton.click();
  await device.expectRows(["milk"]);
  await expect(device.addBox).toHaveValue("");
  expect(server.records("items")).toHaveLength(1);
});

test("adds a suggestion with the keyboard", async ({ device, server }) => {
  seedPurchases(server, "milk", [NOW]);
  await device.login();
  await device.type("mi");
  await expect(device.suggestions).toHaveText(["milk"]);
  await device.addBox.press("ArrowDown");
  await device.addBox.press("Enter");
  await expect(device.addBox).toHaveValue("milk");
  await device.addButton.click();
  await device.expectRows(["milk"]);
});

test("shows at most five suggestions", async ({ device, server }) => {
  ["apple", "apricot", "avocado", "almonds", "aubergine", "anchovies"].forEach((name) =>
    seedListEntry(server, name),
  );
  await device.login();
  await device.type("a");
  await expect(device.suggestions).toHaveCount(5);
});

test("suggests items added since the page opened, on any device", async ({ device, newDevice }) => {
  const other = await newDevice();
  await device.login();
  await other.login();

  await device.add("kiwi");
  await device.type("kiw");
  await expect(device.suggestions).toHaveText(["kiwi"]);

  // Another device's change arrives while still typing
  await device.type("oat m");
  await other.add("oat milk");
  await expect(device.suggestions).toHaveText(["oat milk"]);
  await expect(device.addBox).toHaveValue("oat m");
});
