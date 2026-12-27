import { expect, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { FakeInstant, type DeviceLink } from "./fakeInstant";
import { NOW } from "./seed";

type AppPage = "" | "templates" | "history" | "tasks" | "tasks-archive" | `template/${string}`;

/** A phone running Loop, with the actions a person would take on it. */
export class Device {
  /** Errors the page hit. Tests fail if any are left here. */
  readonly errors: string[] = [];

  private constructor(
    readonly page: Page,
    private readonly context: BrowserContext,
    private readonly server: FakeInstant,
    private readonly link: DeviceLink,
  ) {
    page.on("pageerror", (error) => this.errors.push(error.message));
    page.on("console", (message) => {
      // The browser logs every request that fails, which is expected while offline
      const expected = /Failed to load resource|WebSocket|ERR_INTERNET_DISCONNECTED/;
      if (message.type() === "error" && !expected.test(message.text())) {
        this.errors.push(message.text());
      }
    });
  }

  static async start(context: BrowserContext, server: FakeInstant) {
    const link: DeviceLink = { online: true };
    await context.clock.setFixedTime(NOW);
    await context.routeWebSocket(/instantdb\.com/, (socket) => server.connect(socket, link));
    await context.route(/instantdb\.com/, async (route) => {
      const request = route.request();
      if (!link.online) return route.abort("internetdisconnected");
      const headers = {
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
      };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const { pathname } = new URL(request.url());
      if (!pathname.startsWith("/runtime/")) return route.abort();
      return route.fulfill({ ...server.authenticate(pathname, request.postDataJSON()), headers });
    });
    return new Device(await context.newPage(), context, server, link);
  }

  // ---- Getting around ----

  async login() {
    await this.page.goto("");
    await this.page.getByLabel("Email").fill(this.server.user.email);
    await this.page.getByRole("button", { name: "Send Magic Code" }).click();
    await this.page.getByLabel("Magic code").fill(FakeInstant.MAGIC_CODE);
    await this.page.getByRole("button", { name: "Verify Magic Code" }).click();
    await expect(this.page.getByRole("heading", { name: "Shopping list" })).toBeVisible();
  }

  /** Opens a page by its address, which reloads the app. */
  open(page: AppPage) {
    return this.page.goto(page);
  }

  /** The top bar hides when you scroll down, and returns when you scroll up. */
  private showTopBar() {
    return this.page.evaluate(() => window.scrollTo(0, 0));
  }

  async openMenu() {
    await this.showTopBar();
    await this.page.getByRole("button", { name: "Open drawer" }).click();
    await expect(this.menu).toBeVisible();
  }

  async closeMenu() {
    await this.page.getByRole("button", { name: "Close drawer" }).click();
    await expect(this.menu).toBeHidden();
  }

  /** Moves to another page through the menu, without reloading. */
  async follow(link: string) {
    await this.openMenu();
    await this.menu.getByRole("link", { name: link, exact: true }).click();
    await this.closeMenu();
  }

  get menu() {
    return this.page.getByRole("dialog", { name: "Menu" });
  }

  // ---- Conditions ----

  setTime(time: Date) {
    return this.context.clock.setFixedTime(time);
  }

  async goOffline() {
    await this.context.setOffline(true);
    this.link.online = false;
    this.server.disconnect(this.link);
  }

  async goOnline() {
    this.link.online = true;
    await this.context.setOffline(false);
  }

  // ---- The shopping list, and the same list in the template editor ----

  get addBox() {
    return this.page.getByPlaceholder("Add list item");
  }

  get addButton() {
    return this.page.getByRole("button", { name: "Add list item" });
  }

  async add(...names: string[]) {
    for (const name of names) {
      await this.addBox.fill(name);
      await this.addButton.click();
      await expect(this.addBox).toHaveValue("");
    }
  }

  /** One entry in a list, or one task card. */
  row(name: string): Locator {
    return this.page.getByRole("group", { name, exact: true });
  }

  /** The tick box on an entry or task, for checking its state. Use `tick` to change it. */
  tickBox(name: string): Locator {
    return this.row(name).getByRole("checkbox");
  }

  /** Ticks or unticks an entry or task. */
  tick(name: string) {
    // The real checkbox is visually hidden, so tap its label as a person would
    return this.row(name).locator("label").click();
  }

  delete(name: string) {
    return this.page.getByRole("button", { name: `Delete ${name}`, exact: true }).click();
  }

  get lockSwitch() {
    return this.page.getByRole("checkbox", { name: "Lock list" });
  }

  /** Checks the names in the main list or on the task cards, in order. */
  async expectRows(names: string[]) {
    const rows = this.page.locator('[role="group"][aria-label]:not([role="region"] *)');
    await expect
      .poll(() => rows.evaluateAll((all) => all.map((row) => row.getAttribute("aria-label"))))
      .toEqual(names);
  }

  // ---- Suggestions ----

  /** Types into the add box one key at a time, so that suggestions appear. */
  async type(text: string) {
    // The suggestion box moves the cursor just after each key, which can undo
    // selecting the old text if it happens within milliseconds
    await expect(async () => {
      await this.addBox.clear();
      await expect(this.addBox).toHaveValue("", { timeout: 100 });
    }).toPass();
    await this.addBox.pressSequentially(text);
  }

  get suggestions() {
    return this.page.getByRole("option");
  }

  // ---- History ----

  historyRow(name: string) {
    return this.page.getByRole("button", { name: `${name} - bought`, exact: false });
  }

  async rename(name: string, newName: string) {
    await this.historyRow(name).click();
    await this.renameBox.fill(newName);
    await this.page.getByRole("button", { name: "Save name" }).click();
  }

  get renameBox() {
    // Closed items keep a hidden box
    return this.page.getByLabel("Rename").filter({ visible: true });
  }

  // ---- Tasks ----

  get dialog() {
    return this.page.getByRole("dialog", { name: /Task$/ });
  }

  async openTaskFilters() {
    await this.showTopBar();
    await this.page.getByRole("combobox", { name: "Filter tasks" }).click();
  }

  async showTasks(filter: string) {
    await this.openTaskFilters();
    await this.page.getByRole("option", { name: `${filter} (` }).click();
    await expect(this.page.getByRole("listbox")).toBeHidden();
  }

  async editTask(title: string) {
    await this.row(title).getByRole("button", { name: title }).click();
    await expect(this.dialog).toBeVisible();
  }

  async closeTask() {
    await this.dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(this.dialog).toBeHidden();
  }
}
