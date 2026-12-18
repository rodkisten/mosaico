import { chromium } from "playwright";

const action = process.argv[2];

if (!["verify", "reload"].includes(action)) {
  throw new Error(`Unsupported runtime action: ${action}`);
}
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");

let failures = 0;
let inspected = 0;

try {
  const pages = browser
    .contexts()
    .flatMap((context) => context.pages())
    .filter((page) => {
      try {
        return new URL(page.url()).origin === "https://x.com";
      } catch {
        return false;
      }
    });

  if (!pages.length) {
    throw new Error("No X tabs found");
  }

  for (const page of pages) {
    if (action === "reload") {
      await page.reload({
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });
    }

    await page
      .locator("#x3-root")
      .waitFor({
        state: "attached",
        timeout: 15000,
      })
      .catch(() => {});

    const report = await page.evaluate(() => {
      const root = document.querySelector("#x3-root");

      const portals = [
        ...document.querySelectorAll('[data-x3-portal="quick-add"]'),
      ];

      const buttons = portals.flatMap((portal) =>
        [...portal.querySelectorAll("button")].map((el) => {
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          const svg = el.querySelector("svg");

          const valid =
            Math.abs(rect.width - 36) <= 1 &&
            Math.abs(rect.height - 36) <= 1 &&
            !!svg;

          return {
            title: el.title,
            aria: el.getAttribute("aria-label"),
            text: el.textContent?.trim(),
            width: Math.round(rect.width * 100) / 100,
            height: Math.round(rect.height * 100) / 100,
            svg: !!svg,
            classes: el.className,
            font: style.fontFamily,
            valid,
          };
        }),
      );

      return {
        path: location.pathname,
        mounted: !!root,
        channel: root?.getAttribute("data-x3-channel") || null,
        channelId: root?.getAttribute("data-x3-channel-id") || null,
        owner: document.documentElement.getAttribute("data-x3-runtime-owner"),
        version:
          root?.getAttribute("data-version") ||
          root?.getAttribute("data-x3-version") ||
          null,
        portals: portals.length,
        buttons,
      };
    });

    inspected++;

    console.log("\n━━━ X3 TAB ━━━");
    console.log(report.path);
    console.log("Mounted:", report.mounted);
    console.log("Channel:", report.channel || "Not exposed");
    console.log("Channel ID:", report.channelId || "Not exposed");
    console.log("Owner:", report.owner || "Not exposed");
    console.log("Version:", report.version || "Not exposed");
    console.log("Portals:", report.portals);
    console.log("Buttons:", report.buttons.length);

    const invalid = report.buttons.filter((b) => !b.valid);

    console.log("Valid buttons:", report.buttons.length - invalid.length);

    console.log("Invalid buttons:", invalid.length);

    const unique = new Map();

    for (const button of invalid) {
      const key = JSON.stringify([
        button.title,
        button.aria,
        button.text,
        button.classes,
      ]);

      unique.set(key, button);
    }

    for (const button of unique.values()) {
      console.log(JSON.stringify(button, null, 2));
    }

    if (!report.mounted || invalid.length) {
      failures++;
    }

    if (!report.buttons.length) {
      console.log("SKIP: No quick-add buttons on this route");
    }
  }

  console.log("\n━━━ RUNTIME SUMMARY ━━━");
  console.log("Tabs:", inspected);
  console.log("Failed:", failures);
} catch (error) {
  console.error(error);
  failures++;
}

process.exit(failures ? 1 : 0);
