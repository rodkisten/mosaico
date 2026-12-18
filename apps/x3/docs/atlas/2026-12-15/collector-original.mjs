import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";

const ROOT = "/data/artifacts/x3-atlas";
const CDP = "http://127.0.0.1:9222";
const ACCOUNT = process.env.ATLAS_ACCOUNT;
if (!ACCOUNT || !/^[A-Za-z0-9_]{1,15}$/.test(ACCOUNT)) {
  throw new Error("Set ATLAS_ACCOUNT to a valid handle");
}
const ORIGIN = "https://x.com";
const operations = new Map();
const pending = new Set();
const visited = new Set();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
      Object.entries(value).map(([k, v]) => [k, shape(v, depth + 1)]),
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
    };

    operations.set(key, op);
    console.log(`  ◉ ${method} ${operation}`);
  }

  op.requests++;
  const status = response.status();
  op.statuses[status] = (op.statuses[status] || 0) + 1;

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
    const body = await response.json();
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
    capturedAt: new Date().toISOString(),
    visitedPages: visited.size,
    operations: [...operations.values()].sort((a, b) =>
      a.operation.localeCompare(b.operation),
    ),
  };

  await mkdir(ROOT, { recursive: true, mode: 0o700 });

  await writeFile(`${ROOT}/latest.json`, JSON.stringify(data, null, 2), {
    mode: 0o600,
  });
}

async function scroll(page, rounds = 5) {
  for (let i = 0; i < rounds; i++) {
    await page.evaluate(() => {
      window.scrollBy(0, Math.max(innerHeight * 0.85, 400));
    });
    await sleep(900);
  }
}

async function visit(page, path, rounds = 3) {
  const url = new URL(path, ORIGIN);

  if (url.origin !== ORIGIN || visited.has(url.pathname + url.search)) {
    return;
  }

  visited.add(url.pathname + url.search);
  console.log(`\n  ▸ Exploring page ${visited.size}`);

  try {
    await page.goto(url.href, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });

    await sleep(2500);
    await scroll(page, rounds);
    await snapshot();

    console.log(`  ✓ Operations discovered: ${operations.size}`);
  } catch (error) {
    console.log(`  × Navigation: ${error.name}`);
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
    const task = capture(response).catch(() => {});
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
    8,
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
  await visit(page, "/notifications", 3);

  await Promise.race([Promise.allSettled([...pending]), sleep(15000)]);

  await snapshot();

  console.log("\n━━━ X3 ATLAS · SUMMARY ━━━");
  console.log("Pages:", visited.size);
  console.log("Operations:", operations.size);

  for (const op of operations.values()) {
    console.log(
      `${op.method.padEnd(5)} ${op.operation}`,
      `requests=${op.requests}`,
      `contracts=${op.contracts.length}`,
      `status=${JSON.stringify(op.statuses)}`,
    );
  }

  console.log("Snapshot:", `${ROOT}/latest.json`);
} finally {
  if (page) await page.close().catch(() => {});
  await browser.close();
}
