import { chromium } from "playwright";
import { mkdir, writeFile, rename } from "node:fs/promises";

const ROOT = "/data/artifacts/x3-atlas";
const CDP = "http://127.0.0.1:9222";
const ACCOUNT = process.env.ATLAS_ACCOUNT;
if (!ACCOUNT || !/^[A-Za-z0-9_]{1,15}$/.test(ACCOUNT)) {
  throw new Error("Set ATLAS_ACCOUNT to a valid handle");
}
const ORIGIN = "https://x.com";
const operations = new Map();
const startedAt = Date.now();
const RUN_ID = new Date(startedAt).toISOString().replace(/[:.]/g, "-");
const RUN_ROOT = `${ROOT}/runs/${RUN_ID}`;
const completed = new Set();
const failed = new Set();
const MAX_PAGES = Math.max(
  1,
  Math.min(48, Number(process.env.ATLAS_MAX_PAGES) || 20),
);
const MAX_DURATION = 15 * 60 * 1000;
const MAX_PENDING = 16;
const MAX_BODY = 2 * 1024 * 1024;
let halted = false;
let haltReason = null;
let dropped = 0;
let failures = 0;

function halt(reason) {
  if (halted) return;
  halted = true;
  haltReason = reason;
  console.log(`  ■ Discovery halted: ${reason}`);
}

function shouldStop() {
  if (Date.now() - startedAt > MAX_DURATION) {
    halt("duration budget exhausted");
  }
  return halted;
}
const pending = new Set();
const visited = new Set();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function drain(timeout = 10000) {
  let timer;
  try {
    await Promise.race([
      Promise.allSettled([...pending]),
      new Promise((resolve) => {
        timer = setTimeout(() => {
          halt("collector drain timeout");
          resolve();
        }, timeout);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function shape(value, depth = 0) {
  if (depth > 24) return "…";
  if (value === null) return "null";

  if (Array.isArray(value)) {
    const variants = new Map();
    for (const item of value.slice(0, 100)) {
      const s = shape(item, depth + 1);
      variants.set(JSON.stringify(s), s);
    }
    return [...variants.values()];
  }

  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [
          /^[A-Za-z_][A-Za-z0-9_]{0,100}$/.test(k) ? k : "<dynamic-key>",
          shape(v, depth + 1),
        ]),
    );
  }

  return typeof value;
}

function variables(value) {
  if (!value || typeof value !== "object") return {};

  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [
      k,
      typeof v === "boolean" ? v : shape(v),
    ]),
  );
}

function parse(value) {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function collectEnums(value, target) {
  if (!value || typeof value !== "object") return;

  for (const [key, val] of Object.entries(value)) {
    if (
      [
        "__typename",
        "cursor_type",
        "cursorType",
        "direction",
        "list_display_type",
      ].includes(key) &&
      typeof val === "string" &&
      /^[A-Za-z0-9_]{1,100}$/.test(val)
    ) {
      target[key] ??= [];
      if (!target[key].includes(val)) target[key].push(val);
    }

    if (typeof val === "object") collectEnums(val, target);
  }
}

function parseRetryAfter(value, now = Date.now()) {
  if (typeof value !== "string") return null;

  const raw = value.trim();
  if (!raw) return null;

  if (/^[0-9]+$/.test(raw)) {
    const seconds = Number(raw);
    return Number.isSafeInteger(seconds) ? seconds : null;
  }

  if (!/^[A-Za-z]{3}, /.test(raw)) return null;

  const date = Date.parse(raw);

  return Number.isFinite(date)
    ? Math.max(0, Math.ceil((date - now) / 1000))
    : null;
}

async function capture(response) {
  const request = response.request();
  const url = new URL(request.url());

  if (
    url.hostname !== "x.com" &&
    url.hostname !== "twitter.com" &&
    !url.hostname.endsWith(".x.com") &&
    !url.hostname.endsWith(".twitter.com")
  )
    return;

  const match = url.pathname.match(
    /\/graphql\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_]+)$/,
  );

  if (!match) return;

  const method = request.method();
  if (!["GET", "POST"].includes(method)) return;

  const [, queryId, operation] = match;
  const key = `${url.origin}:${operation}:${method}:${queryId}`;

  let op = operations.get(key);

  if (!op) {
    op = {
      operation,
      queryId,
      method,
      origin: url.origin,
      path: url.pathname,
      statuses: {},
      variables: {},
      features: {},
      enums: {},
      contracts: [],
      requests: 0,
      unavailable: 0,
      graphqlErrors: 0,
      httpErrors: 0,
      oversized: 0,
    };

    operations.set(key, op);
    console.log(`  ◉ ${method} ${operation}`);
  }

  op.requests++;
  const status = response.status();
  op.statuses[status] = (op.statuses[status] || 0) + 1;

  if (status === 429) {
    op.httpErrors++;
    halt("HTTP 429; rate limit reached");
    const retryAfter = await response.headerValue("retry-after");
    const seconds = parseRetryAfter(retryAfter);

    if (seconds !== null) {
      op.retryAfterSeconds = seconds;
    }
    return;
  }

  if (status < 200 || status >= 300) {
    op.httpErrors++;
    return;
  }

  const post = parse(request.postData() || "{}") || {};

  Object.assign(
    op.variables,
    variables(parse(url.searchParams.get("variables")) || post.variables),
  );

  Object.assign(
    op.features,
    variables(parse(url.searchParams.get("features")) || post.features),
  );

  try {
    const declared = Number(
      (await response.headerValue("content-length")) || 0,
    );

    if (declared > MAX_BODY) {
      op.oversized++;
      return;
    }

    const buffer = await response.body();

    if (buffer.length > MAX_BODY) {
      op.oversized++;
      return;
    }

    const body = JSON.parse(buffer.toString("utf8"));

    if (body.errors?.length) {
      op.graphqlErrors++;
      return;
    }

    if (!body.data) {
      op.unavailable++;
      return;
    }
    const contract = shape(body);
    const signature = JSON.stringify(contract);

    if (
      op.contracts.length < 12 &&
      !op.contracts.some((c) => JSON.stringify(c) === signature)
    ) {
      op.contracts.push(contract);
    }

    collectEnums(body, op.enums);
  } catch {
    op.unavailable++;
  }
}

async function snapshot() {
  const data = {
    schemaVersion: 3,
    runId: RUN_ID,
    completedPages: completed.size,
    failedPages: failed.size,
    capturedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    halted,
    haltReason,
    dropped,
    failures,
    visitedPages: visited.size,
    operations: [...operations.values()].sort((a, b) =>
      a.operation.localeCompare(b.operation),
    ),
  };

  await mkdir(RUN_ROOT, { recursive: true, mode: 0o700 });

  const payload = JSON.stringify(data, null, 2);
  const temporary = `${RUN_ROOT}/snapshot.tmp`;

  await writeFile(temporary, payload, { mode: 0o600 });
  await rename(temporary, `${RUN_ROOT}/snapshot.json`);

  const latest = `${ROOT}/latest-${RUN_ID}.tmp`;
  await writeFile(latest, payload, { mode: 0o600 });
  await rename(latest, `${ROOT}/latest.json`);
}

async function scroll(page, rounds = 5) {
  for (let i = 0; i < rounds; i++) {
    if (shouldStop()) break;
    await page.evaluate(() => {
      window.scrollBy(0, Math.max(innerHeight * 0.85, 400));
    });
    await sleep(1800);
  }
}

async function visit(page, path, rounds = 3) {
  if (shouldStop()) return;
  if (visited.size >= MAX_PAGES) {
    halt("page budget exhausted");
    return;
  }

  const url = new URL(path, ORIGIN);

  if (url.origin !== ORIGIN || visited.has(url.pathname + url.search)) {
    return;
  }

  visited.add(url.pathname + url.search);
  console.log(`\n  ▸ Exploring page ${visited.size}`);

  try {
    const nativeLink = page.locator("a[href]").filter({
      visible: true,
    });

    const hrefs = await nativeLink.evaluateAll((nodes) =>
      nodes.map((n) => n.href),
    );

    const index = hrefs.indexOf(url.href);

    if (index >= 0) {
      await nativeLink.nth(index).click({ timeout: 5000 });
      await page.waitForURL(url.href, { timeout: 10000 });
    } else {
      await page.goto(url.href, {
        waitUntil: "domcontentloaded",
        timeout: 30000,
      });
    }

    await sleep(4000);
    await scroll(page, rounds);
    await drain();
    if (!halted) completed.add(url.pathname + url.search);
    await snapshot();

    console.log(`  ✓ Operations discovered: ${operations.size}`);
  } catch (error) {
    failures++;
    failed.add(url.pathname + url.search);
    console.log(`  × Navigation: ${error.name}`);
    if (failures >= 3) halt("navigation failure budget exhausted");
  }
}

async function links(page, selector, pattern, limit) {
  const paths = await page
    .locator(selector)
    .evaluateAll((nodes) => nodes.map((node) => node.pathname));

  return [...new Set(paths)]
    .filter((path) => pattern.test(path))
    .slice(0, limit);
}

const browser = await chromium.connectOverCDP(CDP);
const context = browser.contexts()[0];
let page;

try {
  page = await context.newPage();

  page.on("response", (response) => {
    if (halted) return;

    if (!response.url().includes("/graphql/")) return;

    if (pending.size >= MAX_PENDING) {
      dropped++;
      halt("collector backpressure");
      return;
    }

    const task = capture(response).catch(() => {
      failures++;
    });
    pending.add(task);
    task.finally(() => pending.delete(task));
  });

  console.log("━━━ X3 ATLAS · DISCOVERY ━━━");

  console.log("\n━━━ LIST MANAGEMENT ━━━");
  await visit(page, `/${ACCOUNT}/lists`, 12);

  const lists = await links(
    page,
    'main a[href*="/lists/"]',
    /^\/(?:i\/)?lists\/\d+$/,
    3,
  );

  console.log(`  ✓ Lists sampled: ${lists.length}`);

  console.log("\n━━━ LIST TIMELINES AND MEMBERS ━━━");

  for (const list of lists) {
    await visit(page, list, 4);
    await visit(page, `${list}/members`, 5);
    await visit(page, `${list}/followers`, 3);
  }

  console.log("\n━━━ PROFILE ━━━");
  await visit(page, `/${ACCOUNT}`, 4);
  await visit(page, `/${ACCOUNT}/media`, 4);
  await visit(page, `/${ACCOUNT}/with_replies`, 3);
  await visit(page, `/${ACCOUNT}/followers`, 4);
  await visit(page, `/${ACCOUNT}/following`, 4);

  console.log("\n━━━ HOME AND TWEET DETAILS ━━━");
  await visit(page, "/home", 6);

  const tweets = await links(
    page,
    'main a[href*="/status/"]',
    /^\/[^/]+\/status\/\d+$/,
    5,
  );

  for (const tweet of tweets) {
    await visit(page, tweet, 3);
  }

  console.log("\n━━━ SEARCH ━━━");

  for (const query of [
    "Taylor Swift",
    "Taylor Swift filter:native_video",
    "React TypeScript",
  ]) {
    for (const filter of ["live", "user", "media"]) {
      const params = new URLSearchParams({
        q: query,
        src: "typed_query",
        f: filter,
      });

      await visit(page, `/search?${params}`, 3);
    }
  }

  console.log("\n━━━ ADDITIONAL SURFACES ━━━");
  await visit(page, "/explore", 4);
  await visit(page, "/i/bookmarks", 4);
  // Notifications can automatically mark items as seen.
  // Do not visit them in the default discovery recipe.

  await drain(15000);

  await snapshot();

  console.log("\n━━━ X3 ATLAS · SUMMARY ━━━");
  console.log("Attempted pages:", visited.size);
  console.log("Completed pages:", completed.size);
  console.log("Failed pages:", failed.size);
  console.log("Run:", RUN_ID);
  console.log("Operations:", operations.size);

  for (const op of operations.values()) {
    console.log(
      `${op.method.padEnd(5)} ${op.operation}`,
      `requests=${op.requests}`,
      `contracts=${op.contracts.length}`,
      `status=${JSON.stringify(op.statuses)}`,
    );
  }

  console.log("Snapshot:", `${RUN_ROOT}/snapshot.json`);
} finally {
  if (page) await page.close().catch(() => {});
  await browser.close();
}
