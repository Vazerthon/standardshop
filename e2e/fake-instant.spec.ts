import { expect, test } from "@playwright/test";
import { FakeInstant } from "./support/fakeInstant";
import { seedListEntry } from "./support/seed";

// The other tests are only as good as the fake server. These check that it
// enforces the rules the real one does, each found by trying it on the real one.

const setUp = () => {
  const server = new FakeInstant();
  const attribute = (entity: string, label: string) =>
    server["field"](entity, label).id;
  const milk = seedListEntry(server, "milk");
  seedListEntry(server, "bread");
  const item = (name: string) => server.record("items", { name }).id;
  return { server, attribute, milk, item };
};

test("a unique key can't be freed and reused in one transaction", () => {
  const { server, attribute, item } = setUp();
  const key = attribute("items", "nameAndUserId");
  const milkKey = server.record("items", { name: "milk" }).nameAndUserId;
  const before = server.records("items");
  const free = ["add-triple", item("milk"), key, "parked"] as [string, ...unknown[]];
  const reuse = ["add-triple", item("bread"), key, milkKey] as [string, ...unknown[]];

  expect(() => server.transact([free, reuse])).toThrow(/unique/);
  expect(server.records("items")).toEqual(before);
  server.transact([free]);
  server.transact([reuse]);
  expect(server.record("items", { name: "bread" }).nameAndUserId).toBe(milkKey);
});

test("an entry can only move between items if it is unlinked first", () => {
  const { server, attribute, milk, item } = setUp();
  const link = attribute("items", "shopListItems");
  const unlink = ["retract-triple", item("milk"), link, milk] as [string, ...unknown[]];
  const relink = ["add-triple", item("bread"), link, milk] as [string, ...unknown[]];

  expect(() => server.transact([relink])).toThrow(/unique/);
  expect(() => server.transact([relink, unlink])).toThrow(/unique/);
  server.transact([unlink, relink]);
  expect(server.record("items", { name: "bread" }).links.shopListItems).toContain(milk);
});

test("records can't be deleted, or saved without an owner", () => {
  const { server, attribute, milk } = setUp();
  expect(() => server.transact([["delete-entity", milk, "shopListItems"]])).toThrow(/Permission denied/);
  const id = "b8a5c1de-0000-4000-8000-000000000000";
  expect(() => server.transact([["add-triple", id, attribute("tasks", "id"), id]])).toThrow(/owner/);
});
