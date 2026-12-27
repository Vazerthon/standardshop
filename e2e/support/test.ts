import { test as base, expect } from "@playwright/test";
import { Device } from "./device";
import { FakeInstant } from "./fakeInstant";

interface Fixtures {
  /** The fake database. Seed it before logging in. */
  server: FakeInstant;
  /** Starts another device, sharing the same account. */
  newDevice: () => Promise<Device>;
  /** A device showing the login page's app, not yet opened. */
  device: Device;
}

/**
 * Every test gets its own empty database, and fails if the app throws an
 * error or makes a change that the database turns down.
 */
export const test = base.extend<Fixtures>({
  // Playwright insists on a destructured first argument, even when unused
  // eslint-disable-next-line no-empty-pattern
  server: async ({}, provide) => {
    const server = new FakeInstant();
    await provide(server);
    expect(server.rejections, "writes the database turned down").toEqual([]);
  },

  newDevice: async ({ browser, server }, provide) => {
    const devices: Device[] = [];
    const contexts: { close: () => Promise<void> }[] = [];
    await provide(async () => {
      const context = await browser.newContext();
      contexts.push(context);
      const device = await Device.start(context, server);
      devices.push(device);
      return device;
    });
    const errors = devices.flatMap((device) => device.errors);
    await Promise.all(contexts.map((context) => context.close()));
    expect(errors, "errors in the app").toEqual([]);
  },

  device: async ({ newDevice }, provide) => {
    await provide(await newDevice());
  },

  // Service workers would hide requests from the fake server. The PWA tests turn them on.
  serviceWorkers: "block",
});

export { expect };
