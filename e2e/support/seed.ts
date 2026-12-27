import type { FakeInstant } from "./fakeInstant";

/** The time on every test device, unless a test changes it. A Saturday afternoon. */
export const NOW = new Date("2026-06-20T15:30:00Z");

export const daysAgo = (days: number) =>
  new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
export const minutesAfterNow = (minutes: number) =>
  new Date(NOW.getTime() + minutes * 60 * 1000);

/** Finds or saves an item, following the app's naming rules. */
const seedItem = (server: FakeInstant, name: string) =>
  server.records("items").find((item) => item.name === name)?.id ??
  server.create("items", {
    name,
    createdAt: daysAgo(100),
    nameAndUserId: `${name}:${server.user.id}`,
  });

interface ListEntry {
  quantity?: number;
  checkedAt?: Date;
  deletedAt?: Date;
}

/** Puts an item on the shopping list. */
export const seedListEntry = (
  server: FakeInstant,
  name: string,
  { quantity = 1, checkedAt, deletedAt }: ListEntry = {},
) =>
  server.create(
    "shopListItems",
    {
      quantity,
      checkedAt,
      deletedAt,
      createdAt: daysAgo(100),
      sortOrder: server.records("shopListItems").length + 1,
    },
    { item: seedItem(server, name) },
  );

/** Records past purchases, already cleared from the list as they usually are. */
export const seedPurchases = (
  server: FakeInstant,
  name: string,
  dates: Date[],
  quantity = 1,
) =>
  dates.forEach((date) =>
    seedListEntry(server, name, { quantity, checkedAt: date, deletedAt: date }),
  );

/** Saves a template, given its items and their quantities. */
export const seedTemplate = (
  server: FakeInstant,
  name: string,
  items: Record<string, number> = {},
) => {
  const template = server.create("templates", { name, createdAt: daysAgo(50) });
  Object.entries(items).forEach(([item, quantity], index) =>
    server.create(
      "templateItems",
      { quantity, sortOrder: index + 1, createdAt: daysAgo(50) },
      { template, item: seedItem(server, item) },
    ),
  );
  return template;
};

interface TaskDetails {
  frequency?: number;
  description?: string;
  deletedAt?: Date;
  completed?: Date[];
}

/** Saves a task and the dates it was completed. */
export const seedTask = (
  server: FakeInstant,
  title: string,
  { completed = [], ...details }: TaskDetails = {},
) => {
  const task = server.create("tasks", { title, ...details });
  completed.forEach((completedAt) =>
    server.create("taskCompletions", { completedAt }, { task }),
  );
  return task;
};
