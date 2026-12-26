import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import {
  link,
  mkdir,
  readFile,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

type JobState = "pending" | "sending" | "delivered" | "uncertain" | "rejected";
type Job = {
  id: string;
  chatId: string;
  fileId: string;
  state: JobState;
  createdAt: string;
  updatedAt: string;
  messageId?: number;
  telegramFileId?: string;
  telegramFileUniqueId?: string;
  error?: string;
};
type JobInput = { chatId: string; fileId: string; idempotencyKey: string };

const port = Number(process.env.RELAY_BOT_GATEWAY_PORT ?? "18083");
const dataDir =
  process.env.RELAY_BOT_GATEWAY_DATA_DIR ?? "/var/lib/relay-bot-gateway";
const apiUrl = process.env.TELEGRAM_BOT_API_URL ?? "http://127.0.0.1:18082";
const token = process.env.RELAY_BOT_TEST_TOKEN ?? "";
const secret = process.env.RELAY_BOT_GATEWAY_TOKEN ?? "";
const ready = /^\d+:[A-Za-z0-9_-]+$/.test(token) && secret.length >= 32;

function respond(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(JSON.stringify(body));
}

function authenticated(req: IncomingMessage) {
  const auth = req.headers.authorization;
  if (typeof auth !== "string" || !auth.startsWith("Bearer ")) return false;
  const candidate = Buffer.from(auth.slice(7));
  const expected = Buffer.from(secret);
  return (
    ready &&
    candidate.length === expected.length &&
    timingSafeEqual(candidate, expected)
  );
}

async function requestBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += data.byteLength;
    if (size > 8192) throw new Error("payload_too_large");
    chunks.push(data);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function jobPath(id: string) {
  return join(dataDir, id + ".json");
}
async function load(id: string): Promise<Job | null> {
  try {
    return JSON.parse(await readFile(jobPath(id), "utf8")) as Job;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
async function save(job: Job) {
  const target = jobPath(job.id);
  const temporary = target + "." + randomUUID() + ".tmp";
  await writeFile(temporary, JSON.stringify(job) + "\n", {
    mode: 0o600,
    flag: "wx",
  });
  try {
    await rename(temporary, target);
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}
async function telegram(method: string, params: Record<string, string>) {
  const response = await fetch(new URL("/bot" + token + "/" + method, apiUrl), {
    method: "POST",
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error("telegram_http_" + response.status);
  const body = (await response.json()) as { ok: boolean; result?: any };
  if (!body.ok || !body.result) throw new Error("telegram_rejected");
  return body.result;
}
async function checkStorageReady(): Promise<boolean> {
  const probe = join(dataDir, ".health-" + randomUUID());

  try {
    await writeFile(probe, "ready", {
      mode: 0o600,
      flag: "wx",
    });
    return (await readFile(probe, "utf8")) === "ready";
  } catch {
    return false;
  } finally {
    await unlink(probe).catch(() => undefined);
  }
}

async function checkTelegramReady(): Promise<boolean> {
  try {
    const response = await fetch(new URL("/bot" + token + "/getMe", apiUrl), {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(2500),
    });

    if (!response.ok) {
      await response.body?.cancel();
      return false;
    }

    const body = (await response.json()) as {
      ok?: boolean;
      result?: { id?: number; is_bot?: boolean };
    };

    return (
      body.ok === true &&
      body.result?.is_bot === true &&
      Number.isSafeInteger(body.result.id) &&
      String(body.result.id) === token.split(":")[0]
    );
  } catch {
    return false;
  }
}

async function gatewayHealth(res: ServerResponse) {
  const [telegramReady, storageReady] = await Promise.all([
    checkTelegramReady(),
    checkStorageReady(),
  ]);

  const ok = telegramReady && storageReady;

  respond(res, ok ? 200 : 503, {
    ok,
    protocol: 1,
    telegramReady,
    storageReady,
  });
}

function validInput(value: unknown): value is JobInput {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.chatId === "string" &&
    /^-?\d{1,20}$/.test(v.chatId) &&
    typeof v.fileId === "string" &&
    v.fileId.length > 0 &&
    v.fileId.length < 1024 &&
    typeof v.idempotencyKey === "string" &&
    /^[A-Za-z0-9._:-]{8,160}$/.test(v.idempotencyKey)
  );
}
async function createJob(input: JobInput) {
  const id = createHash("sha256").update(input.idempotencyKey).digest("hex");
  const existing = await load(id);
  if (existing) return { job: existing, created: false };
  const timestamp = new Date().toISOString();
  const job: Job = {
    id,
    chatId: input.chatId,
    fileId: input.fileId,
    state: "pending",
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  const temporary = jobPath(id) + "." + randomUUID() + ".tmp";
  await writeFile(temporary, JSON.stringify(job) + "\n", {
    mode: 0o600,
    flag: "wx",
  });
  try {
    await link(temporary, jobPath(id));
    return { job, created: true };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      return { job: await load(id), created: false };
    throw error;
  } finally {
    await unlink(temporary).catch(() => undefined);
  }
}
async function send(job: Job) {
  // Persist the uncertain state BEFORE entering the non-transactional Telegram API.
  // Any crash or timeout must never automatically resend the message.
  job.state = "sending";
  job.updatedAt = new Date().toISOString();
  await save(job);
  try {
    const result = await telegram("sendDocument", {
      chat_id: job.chatId,
      document: job.fileId,
    });
    job.messageId = result.message_id;
    job.telegramFileId = result.document?.file_id;
    job.telegramFileUniqueId = result.document?.file_unique_id;
    job.state = "delivered";
  } catch {
    job.state = "uncertain";
    job.error = "Delivery outcome unknown; reconcile manually before retry.";
  }
  job.updatedAt = new Date().toISOString();
  await save(job);
  return job;
}

await mkdir(dataDir, { recursive: true, mode: 0o700 });
if (!ready)
  throw new Error(
    "Gateway requires RELAY_BOT_GATEWAY_TOKEN (32+ bytes) and staging bot token",
  );
const server = createServer(async (req, res) => {
  try {
    if (req.url === "/health" && req.method === "GET")
      return respond(res, 200, { ok: true });
    if (!authenticated(req))
      return respond(res, 401, { ok: false, error: "unauthorized" });
    if (req.url === "/v1/health" && req.method === "GET")
      return await gatewayHealth(res);
    if (req.url === "/v1/capabilities" && req.method === "GET") {
      return respond(res, 200, {
        ok: true,
        uploadMaxBytes: 2_000_000_000,
        transport: "local-bot-api",
        staging: true,
      });
    }
    const match = /^\/v1\/jobs\/([a-f0-9]{64})$/.exec(req.url ?? "");
    if (match && req.method === "GET") {
      const job = await load(match[1]);
      return respond(
        res,
        job ? 200 : 404,
        job ? { ok: true, job } : { ok: false, error: "not_found" },
      );
    }
    if (req.url === "/v1/jobs" && req.method === "POST") {
      let input: unknown;
      try {
        input = await requestBody(req);
      } catch {
        return respond(res, 400, { ok: false, error: "invalid_json_or_size" });
      }
      if (!validInput(input))
        return respond(res, 400, { ok: false, error: "invalid_job" });
      const { job, created } = await createJob(input);
      if (!job) return respond(res, 503, { ok: false });
      if (!created) {
        if (job.chatId !== input.chatId || job.fileId !== input.fileId)
          return respond(res, 409, {
            ok: false,
            error: "idempotency_conflict",
          });
        return respond(res, 200, { ok: true, job, duplicate: true });
      }
      // The caller owns the request lifetime. No background retry on interrupted requests.
      const result = await send(job);
      return respond(res, 201, { ok: true, job: result, duplicate: false });
    }
    return respond(res, 404, { ok: false, error: "not_found" });
  } catch {
    return respond(res, 500, { ok: false, error: "internal_error" });
  }
});

server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  if (address && typeof address !== "string")
    console.log(`RELAY_BOT_GATEWAY_READY=${address.port}`);
});
