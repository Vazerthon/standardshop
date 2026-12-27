import { expect, test } from "./support/test";
import { daysAgo, minutesAfterNow, NOW, seedTask } from "./support/seed";

const noTasks = "No tasks found.";

test("adds a task", async ({ device, server }) => {
  await device.login();
  await device.follow("Tasks");
  await expect(device.page.getByText(noTasks)).toBeVisible();

  await device.page.getByRole("button", { name: "Add task" }).click();
  const save = device.dialog.getByRole("button", { name: "Save", exact: true });
  await expect(save).toBeDisabled();
  await device.dialog.getByLabel("Title").fill("water plants");
  await device.dialog.getByLabel("Description").fill("all rooms");
  await device.dialog.getByLabel("Frequency (days)").fill("7");
  await save.click();
  await expect(device.dialog).toBeHidden();

  await device.showTasks("Weekly");
  const task = device.row("water plants");
  await expect(task).toContainText("all rooms");
  await expect(task).toContainText("7 days");
  await expect(task).toContainText("Never completed");
  expect(server.record("tasks", { title: "water plants" }).frequency).toBe(7);
});

test("edits a task", async ({ device, server }) => {
  const id = seedTask(server, "bins", { frequency: 7, completed: [daysAgo(8)] });
  await device.login();
  await device.follow("Tasks");
  await device.editTask("bins");
  await expect(device.dialog.getByLabel("Title")).toHaveValue("bins");
  await device.dialog.getByLabel("Title").fill("put bins out");
  await device.dialog.getByLabel("Frequency (days)").fill("14");
  await device.dialog.getByRole("button", { name: "Save", exact: true }).click();

  await expect(device.page.getByText(noTasks)).toBeVisible();
  await device.showTasks("All");
  await expect(device.row("put bins out")).toContainText("Due in 6 days");
  expect(server.record("tasks", { id }).links.completions).toHaveLength(1);
});

test("cancelling leaves a task alone", async ({ device, server }) => {
  seedTask(server, "bins", { frequency: 7, completed: [daysAgo(8)] });
  await device.login();
  await device.follow("Tasks");
  await device.editTask("bins");
  await device.dialog.getByLabel("Title").fill("changed");
  await device.closeTask();
  await device.expectRows(["bins"]);
  await device.editTask("bins");
  await expect(device.dialog.getByLabel("Title")).toHaveValue("bins");
});

test("shows when each task is due", async ({ device, server }) => {
  seedTask(server, "overdue 2", { frequency: 7, completed: [daysAgo(9)] });
  seedTask(server, "overdue 1", { frequency: 7, completed: [daysAgo(8)] });
  seedTask(server, "today", { frequency: 7, completed: [daysAgo(7)] });
  seedTask(server, "tomorrow", { frequency: 7, completed: [daysAgo(6)] });
  seedTask(server, "later", { frequency: 7, completed: [daysAgo(30), daysAgo(1)] });
  seedTask(server, "one off", { frequency: 0 });
  await device.login();
  await device.follow("Tasks");
  await device.expectRows(["overdue 2", "overdue 1", "today"]);

  // The most urgent come first, and tasks with no due date last
  await device.showTasks("All");
  await device.expectRows(["overdue 2", "overdue 1", "today", "tomorrow", "later", "one off"]);
  await expect(device.row("overdue 2")).toContainText("Overdue 2 days");
  await expect(device.row("overdue 1")).toContainText("Overdue 1 day");
  await expect(device.row("overdue 1")).not.toContainText("Overdue 1 days");
  await expect(device.row("today")).toContainText("Due today");
  await expect(device.row("tomorrow")).toContainText("Due in 1 day");
  await expect(device.row("later")).toContainText("Due in 6 days");
  await expect(device.row("later")).toContainText("1 day ago");
  await expect(device.row("one off")).toContainText("One-off task");
  await expect(device.row("one off")).not.toContainText("Due");
});

test("filters tasks by how often they repeat", async ({ device, server }) => {
  const frequencies = { "one off": 0, daily: 1, "six days": 6, weekly: 7, "four weeks": 29, monthly: 30, "nearly yearly": 364, yearly: 365 };
  Object.entries(frequencies).forEach(([title, frequency]) => seedTask(server, title, { frequency }));
  seedTask(server, "no frequency");
  await device.login();
  await device.follow("Tasks");

  const expected = {
    "Overdue (0)": [],
    "Frequent (2)": ["daily", "six days"],
    "Weekly (2)": ["four weeks", "weekly"],
    "Monthly+ (2)": ["monthly", "nearly yearly"],
    "Yearly+ (1)": ["yearly"],
    "One off (2)": ["no frequency", "one off"],
  };
  for (const [filter, titles] of Object.entries(expected)) {
    await device.showTasks(filter.replace(/ \(.*/, ""));
    await device.expectRows(titles);
  }
  await device.openTaskFilters();
  await expect(device.page.getByRole("option")).toHaveText([...Object.keys(expected), "All (9)"]);
});

test("completes a task, and undoes it within ten minutes", async ({ device, server }) => {
  seedTask(server, "bins", { frequency: 7, completed: [daysAgo(9)] });
  await device.login();
  await device.follow("Tasks");
  await device.showTasks("All");
  await expect(device.row("bins")).toContainText("Overdue 2 days");

  await device.tick("bins");
  await expect(device.tickBox("bins")).toBeChecked();
  await expect(device.row("bins")).toContainText("Due in 7 days");

  await device.setTime(minutesAfterNow(9));
  await device.page.reload();
  await device.showTasks("All");
  await expect(device.tickBox("bins")).toBeChecked();
  await device.tick("bins");
  await expect(device.tickBox("bins")).not.toBeChecked();
  await expect(device.row("bins")).toContainText("Overdue 2 days");
});

test("a finished task can be completed again after ten minutes", async ({ device, server }) => {
  seedTask(server, "bins", { frequency: 7, completed: [minutesAfterNow(-10)] });
  await device.login();
  await device.follow("Tasks");
  await device.showTasks("All");
  await expect(device.row("bins")).toContainText("Due in 7 days");
  await expect(device.tickBox("bins")).not.toBeChecked();
});

test("records when a task was completed and deleted, not when the page last changed", async ({ device, server }) => {
  const id = seedTask(server, "bins", { frequency: 7, completed: [daysAgo(9)] });
  await device.login();
  await device.follow("Tasks");
  await device.showTasks("All");

  await device.setTime(minutesAfterNow(60));
  await device.tick("bins");
  await expect.poll(() => server.records("taskCompletions").map((c) => c.completedAt))
    .toContain(minutesAfterNow(60).toISOString());

  await device.editTask("bins");
  await device.setTime(minutesAfterNow(120));
  await device.dialog.getByRole("button", { name: "Delete task" }).click();
  await expect.poll(() => server.record("tasks", { id }).deletedAt)
    .toBe(minutesAfterNow(120).toISOString());
});

test("deleted tasks move to the archive, where they can't be completed", async ({ device, server }) => {
  seedTask(server, "bins", { frequency: 7, completed: [daysAgo(9)] });
  await device.login();
  await device.follow("Tasks");
  await device.editTask("bins");
  await device.dialog.getByRole("button", { name: "Delete task" }).click();
  await expect(device.dialog).toBeHidden();
  await expect(device.page.getByText(noTasks)).toBeVisible();

  await device.follow("Tasks Archive");
  await device.expectRows(["bins"]);
  await expect(device.tickBox("bins")).toBeDisabled();
});

test.describe("completion history", () => {
  test("lists completions newest first, and deletes them", async ({ device, server }) => {
    seedTask(server, "bins", { frequency: 7, completed: [daysAgo(16), daysAgo(8), daysAgo(24)] });
    await device.login();
    await device.follow("Tasks");
    await expect(device.row("bins")).toContainText("Overdue 1 day");
    await device.editTask("bins");
    const dates = device.dialog.getByLabel("Date completed");
    const values = () => dates.evaluateAll((all) => all.map((input) => (input as HTMLInputElement).value));
    await expect.poll(values).toEqual(["2026-06-12", "2026-06-04", "2026-05-27"]);

    await device.dialog.getByRole("button", { name: "Delete completion" }).first().click();
    await expect.poll(values).toEqual(["2026-06-04", "2026-05-27"]);
    await device.closeTask();
    await expect(device.row("bins")).toContainText("Overdue 9 days");
  });

  // Dates are typed as local days, so check either side of UTC
  for (const timezoneId of ["Europe/London", "America/New_York", "Asia/Kolkata"]) {
    test.describe(timezoneId, () => {
      test.use({ timezoneId });

      test("changes the date and note", async ({ device, server }) => {
        const completedAt = daysAgo(8);
        seedTask(server, "bins", { frequency: 7, completed: [completedAt] });
        await device.login();
        await device.follow("Tasks");
        await device.editTask("bins");
        const date = device.dialog.getByLabel("Date completed");
        const note = device.dialog.getByLabel("Note");
        const save = device.dialog.getByRole("button", { name: "Save completion" });
        const saved = () => server.records("taskCompletions")[0];

        // Saving only a note keeps the exact time
        await note.fill("used feed");
        await save.click();
        await expect.poll(() => saved().note).toBe("used feed");
        expect(new Date(saved().completedAt as string)).toEqual(completedAt);

        // An empty or future date can't be saved
        await date.fill("");
        await expect(date).toHaveValue("");
        await expect(save).toBeDisabled();
        await date.fill("2026-07-01");
        await expect(save).toBeDisabled();

        await date.fill("2026-06-10");
        await save.click();
        await device.closeTask();
        await expect(device.row("bins")).toContainText("Overdue 3 days");
        await device.editTask("bins");
        await expect(date).toHaveValue("2026-06-10");
        await expect(note).toHaveValue("used feed");
      });
    });
  }

  test("a new completion is dated today", async ({ device, server }) => {
    seedTask(server, "bins", { frequency: 7 });
    await device.login();
    await device.follow("Tasks");
    await device.showTasks("Weekly");
    await device.tick("bins");
    await expect(device.row("bins")).toContainText("less than a minute ago");
    await device.editTask("bins");
    await expect(device.dialog.getByLabel("Date completed")).toHaveValue(NOW.toISOString().slice(0, 10));
  });
});
