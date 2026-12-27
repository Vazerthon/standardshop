import { cp, readFile, writeFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { preview } from "vite";
import { expect, test } from "./support/test";
import { seedListEntry, seedTemplate } from "./support/seed";

// These run with the service worker on, as in the installed app
test.use({ serviceWorkers: "allow" });

/** Loads the app twice, so that the second load comes from the service worker. */
const install = async (page: Page) => {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
};

test("opens offline, and keeps offline changes when closed", async ({ device, server }) => {
  seedListEntry(server, "milk");
  const template = seedTemplate(server, "Weekly", { tea: 1 });
  await device.login();
  await install(device.page);
  await device.open(`template/${template}`);
  await device.expectRows(["tea"]);
  await device.open("");
  await device.expectRows(["milk"]);

  await device.goOffline();
  await device.page.reload();
  await device.expectRows(["milk"]);
  await device.add("eggs");
  // The client saves to the device shortly after a change
  await device.page.waitForTimeout(500);
  await device.open(`template/${template}`);
  await device.expectRows(["tea"]);
  await device.open("");
  await device.expectRows(["milk", "eggs"]);
  expect(server.records("shopListItems")).toHaveLength(1);

  await device.goOnline();
  await expect.poll(() => server.records("shopListItems")).toHaveLength(2);
  await device.expectRows(["milk", "eggs"]);
});

test("has everything needed to be installed", async ({ page, request }) => {
  await page.goto("");
  const links = await page
    .locator("link[href]")
    .evaluateAll((all) => all.map((link) => (link as HTMLLinkElement).href));
  const manifestUrl = links.find((url) => url.endsWith(".webmanifest"))!;
  const manifest = await (await request.get(manifestUrl)).json();
  expect(manifest).toMatchObject({ name: "Loop", start_url: "/standardshop/", display: "standalone" });

  const icons = manifest.icons.map(({ src }: { src: string }) => new URL(src, manifestUrl).href);
  for (const url of [...links, ...icons]) {
    const response = await request.get(url);
    // Unknown addresses get the app's page, so check the type too
    expect(response.ok(), url).toBe(true);
    expect(response.headers()["content-type"], url).not.toContain("text/html");
  }
});

test("updates itself after a deploy", async ({ page }, testInfo) => {
  // Serve a copy of the build, so that a new version can replace it
  const site = testInfo.outputPath("site");
  await cp("dist", site, { recursive: true });
  const siteServer = await preview({
    build: { outDir: site },
    preview: { host: "127.0.0.1", port: 4400 },
    logLevel: "error",
  });
  try {
    const url = siteServer.resolvedUrls!.local[0];
    await page.goto(url);
    await install(page);
    await expect(page).toHaveTitle("Loop");

    const replace = async (file: string, from: RegExp, to: string) => {
      const text = await readFile(`${site}/${file}`, "utf8");
      expect(text).toMatch(from);
      await writeFile(`${site}/${file}`, text.replace(from, to));
    };
    await replace("index.html", /<title>.*<\/title>/, "<title>New version</title>");
    await replace("sw.js", /(url:"index\.html",revision:")[^"]+/, "$1new");

    // The first visit downloads the update, and a later one shows it
    await expect(async () => {
      await page.reload();
      await expect(page).toHaveTitle("New version", { timeout: 500 });
    }).toPass();
  } finally {
    await siteServer.close();
  }
});
