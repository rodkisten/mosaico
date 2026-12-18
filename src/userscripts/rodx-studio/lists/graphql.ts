import { RUNTIME_LIMITS } from "@/config/runtime.js";
import { useRuntime } from "@/userscripts/rodx-studio/core/runtime.js";
import { queueRunning } from "@/userscripts/rodx-studio/lists/queue.tsx";
import {
  API_TEMPLATES_KEY,
  APP,
  LIST_URL_RE,
  NAME_REFRESH_LEDGER_KEY,
  cleanListName,
  displayListName,
  getAll,
  getOne,
  loadJSON,
  memberCursorKey,
  membersFor,
  now,
  put,
  putMany,
  refresh,
  routeListId,
  settings,
  sleep,
  state,
  timeText,
  upsertList,
  validHandle,
  validListId,
} from "@/userscripts/rodx-studio/lists/render.tsx";
import { ingestObservedTimeline } from "@/userscripts/rodx-studio/lists/timeline.tsx";
import { scheduleRefresh } from "@/userscripts/rodx-studio/lists/client.js";

// TODO(extract): Move pure GraphQL/URL parsers (`listOperation`, `responseListId`, `operationName`,
// `parseApiListObject`, `bottomCursor`, `walkGraphqlObjects`) into a pure `lib/graphql-list-parser.ts`
// module with Vitest unit tests (Section 4 & Rule 10).

// TODO(extract): Replace direct `localStorage` and `sessionStorage` calls (`API_TEMPLATES_KEY`,
// `NAME_REFRESH_LEDGER_KEY`, `memberCursorKey`, `${APP}:rate-low-until`) with the central
// `RodStorage` wrapper once exported by the shared runtime (Rule 3 & Section 8).

// TODO(extract): Extract `InternalAPIError`, `requestInternal`, `rememberTemplate`, and
// `templateRequest` into a reusable X internal-API client module so timeline/member features
// share one rate-limit and error-redaction pipeline.

const MAX_GRAPH_NODES = 30_000;
const LIST_ID_KEYS = [
  "listId",
  "list_id",
  "list_id_str",
  "listIdStr",
  "id",
] as const;
const SENSITIVE_PARAM_RE =
  /(?:auth|token|csrf|ct0|cookie|secret|password|bearer)/i;
const ALLOWED_TEMPLATE_OPS_RE =
  /^(ListByRestId|ListById|ListDetails|ListLookup|ListMembers|ListLatestTweetsTimeline|ListTweetsTimeline|SearchTimeline|UserByScreenName|ListAddMember|UserLists|ListsManagementPageTimeline|ListOwnerships|ListSubscriptions)$/i;

interface ParsedListSummary {
  id: string;
  name: string;
  nameSource: "api";
}

interface RequestTemplate {
  path: string;
  method: string;
  params: Record<string, string>;
  features: Record<string, unknown> | null;
  readPayload: {
    variables: Record<string, unknown>;
    features: unknown;
    queryId: unknown;
    operationName: unknown;
  } | null;
  queryId: string;
}

interface SessionAuthState {
  authorization: string;
  csrf: string;
  authType: string;
  activeUser: string;
  language: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function safeParseJsonObject(raw: unknown): Record<string, unknown> {
  if (isRecord(raw)) {
    return { ...raw };
  }
  if (typeof raw !== "string" || !raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function resolveListIdKey(vars: Record<string, unknown>): string | undefined {
  return LIST_ID_KEYS.find((key) => key in vars);
}

function redactSensitiveParams(
  params: Record<string, string>,
): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [key, value] of Object.entries(params)) {
    if (!SENSITIVE_PARAM_RE.test(key)) {
      clean[key] = value;
    }
  }
  return clean;
}

function* walkGraphqlObjects(
  root: unknown,
  maxNodes = MAX_GRAPH_NODES,
): Generator<[Record<string, unknown>, string, string]> {
  if (!isRecord(root) && !Array.isArray(root)) {
    return;
  }
  const stack: Array<[unknown, string, string]> = [[root, "", ""]];
  const seen = new WeakSet<object>();
  let visited = 0;

  while (stack.length > 0 && visited++ < maxNodes) {
    const entry = stack.pop();
    if (!entry) {
      break;
    }
    const [node, parentKey, path] = entry;
    if (typeof node !== "object" || node === null || seen.has(node)) {
      continue;
    }
    seen.add(node);

    if (Array.isArray(node)) {
      for (const item of node) {
        if (typeof item === "object" && item !== null) {
          stack.push([item, parentKey, path]);
        }
      }
      continue;
    }

    const record = node as Record<string, unknown>;
    yield [record, parentKey, path];

    for (const [key, value] of Object.entries(record)) {
      if (typeof value === "object" && value !== null) {
        stack.push([value, key, `${path}.${key}`.slice(-350)]);
      }
    }
  }
}

export function listOperation(url: string): boolean {
  if (!/\/(?:i\/api\/)?(?:graphql|2\/lists|1\.1\/lists)/i.test(url)) {
    return false;
  }
  return (
    /list/i.test(url) ||
    (operationName(url) === "SearchTimeline" && Boolean(responseListId(url)))
  );
}

export function responseListId(url: string): string {
  try {
    const u = new URL(url, location.origin);
    for (const key of ["list_id", "listId", "list_id_str", "id"]) {
      const candidate = u.searchParams.get(key);
      if (validListId(candidate)) {
        return String(candidate);
      }
    }
    const vars = safeParseJsonObject(u.searchParams.get("variables"));
    for (const key of ["listId", "list_id", "listIdStr"]) {
      if (validListId(vars[key])) {
        return String(vars[key]);
      }
    }
    const query = String(
      vars.rawQuery || vars.query || u.searchParams.get("q") || "",
    );
    const listFromSearch = query.match(/(?:^|\s)list:(\d{1,30})(?=\s|$)/i)?.[1];
    return listFromSearch || u.pathname.match(LIST_URL_RE)?.[1] || "";
  } catch {
    return "";
  }
}

export function parseApiListObject(
  obj: unknown,
  parentKey = "",
  path = "",
): ParsedListSummary | null {
  if (!isRecord(obj)) {
    return null;
  }
  const legacy = isRecord(obj.legacy) ? obj.legacy : {};
  const type = String(obj.__typename || "");
  const isTypedList = /^(?:List|TwitterList|ListWithMembers|ListResult)$/i.test(
    type,
  );
  if (/^(?:User|Tweet|TimelineTweet|Media|UserResults)$/i.test(type)) {
    return null;
  }
  const listContext =
    /(?:^|\.)(?:list|lists|list_results|list_result|listResult|listResults|owned_lists|ownedLists|subscriptions|ownerships)(?:\.|$)/i.test(
      path,
    ) || /^(?:list|lists|list_result|list_results)$/i.test(parentKey);
  const listFields = [
    "member_count",
    "subscriber_count",
    "members_count",
    "is_private",
    "mode",
    "slug",
    "listType",
  ];
  const hasListMetadata = listFields.some((k) => k in obj || k in legacy);
  if (
    !isTypedList &&
    !(
      hasListMetadata &&
      (listContext || "member_count" in obj || "member_count" in legacy)
    )
  ) {
    return null;
  }
  const id = String(
    obj.rest_id ||
      obj.id_str ||
      obj.list_id ||
      obj.listId ||
      legacy.id_str ||
      legacy.list_id ||
      (isTypedList ? obj.id || legacy.id : "") ||
      "",
  );
  if (!validListId(id)) {
    return null;
  }
  const name = cleanListName(
    obj.name || legacy.name || obj.title || legacy.title || "",
  );
  if (!name) {
    return null;
  }
  return {
    id,
    name,
    nameSource: "api",
  };
}

export async function ingestListResponse(
  data: unknown,
  url: string,
): Promise<void> {
  if (!isRecord(data) && !Array.isArray(data)) {
    return;
  }
  const isMembers = /listmembers|list_members|membersoflist/i.test(url);
  const sourceId = responseListId(url) || (isMembers ? routeListId() : "");
  const foundLists = new Map<string, ParsedListSummary>();
  const foundUsers = new Map<
    string,
    { username: string; name: string; userId: string }
  >();

  for (const [obj, parentKey, path] of walkGraphqlObjects(data)) {
    const result = parseApiListObject(obj, parentKey, path);
    if (result) {
      foundLists.set(result.id, result);
    }
    const legacy = isRecord(obj.legacy) ? obj.legacy : {};
    const core = isRecord(obj.core) ? obj.core : {};
    if (isMembers && validListId(sourceId)) {
      const username =
        obj.screen_name || legacy.screen_name || core.screen_name;
      const type = String(obj.__typename || "");
      if (
        validHandle(username) &&
        (/^User$/i.test(type) || "legacy" in obj || "screen_name" in obj)
      ) {
        const userId = String(obj.rest_id || obj.id_str || legacy.id_str || "");
        const normalizedUsername = String(username).toLowerCase();
        const previous = foundUsers.get(normalizedUsername);
        foundUsers.set(normalizedUsername, {
          username: String(username),
          name: String(legacy.name || core.name || obj.name || "").slice(
            0,
            150,
          ),
          userId: validListId(userId) ? userId : previous?.userId || "",
        });
      }
    }
  }

  state.networkResponses++;
  state.lastListResponseAt = now();
  let changed = false;
  for (const item of foundLists.values()) {
    changed = (await upsertList(item.id, item)) || changed;
  }
  state.confirmedNames += foundLists.size;

  if (isMembers && validListId(sourceId) && foundUsers.size) {
    const previous = await membersFor(sourceId);
    type KnownMember = {
      username: string;
      name?: string;
      userId?: string;
      discoveredAt?: number;
    };
    const known = new Map<string, KnownMember>(
      previous.map((m: KnownMember) => [m.username.toLowerCase(), m] as const),
    );
    const updates = [];
    for (const user of foundUsers.values()) {
      const old = known.get(user.username.toLowerCase());
      if (
        !old ||
        (user.name && old.name !== user.name) ||
        (user.userId && old.userId !== user.userId)
      ) {
        updates.push({
          key: `${sourceId}:${user.username.toLowerCase()}`,
          listId: sourceId,
          username: user.username,
          name: user.name || old?.name || "",
          userId: user.userId || old?.userId || "",
          discoveredAt: old?.discoveredAt || now(),
          syncedAt: now(),
        });
      }
    }
    if (updates.length) {
      await putMany("members", updates);
      changed = true;
    }
    if (!foundLists.has(sourceId)) {
      changed = (await upsertList(sourceId, {})) || changed;
    }
  }

  if (changed) {
    state.lastPassiveSync = timeText(now());
    scheduleRefresh();
  }
  if (foundLists.size || foundUsers.size) {
    scheduleNameRefresh();
  }
}

export let requestTemplates: Record<string, RequestTemplate> = {};

export function initializeListsRequestTemplates(): void {
  requestTemplates = useRuntime().slice(
    "apiTemplates",
    loadJSON(API_TEMPLATES_KEY, {}),
  );
}

export let sessionAuth: SessionAuthState = {
  authorization: "",
  csrf: "",
  authType: "OAuth2Session",
  activeUser: "yes",
  language: "pt",
};

export function initializeListsSessionAuth(): void {
  sessionAuth = {
    authorization: "",
    csrf: "",
    authType: "OAuth2Session",
    activeUser: "yes",
    language: "pt",
  };
}

export function initializeRodX_lists_151(): void {
  state.apiTemplates = Object.keys(requestTemplates);
}

export function csrfCookie(): string {
  try {
    return decodeURIComponent(
      document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/)?.[1] || "",
    );
  } catch {
    return "";
  }
}

export function operationName(url: string): string {
  try {
    return (
      new URL(url, location.origin).pathname.match(
        /\/graphql\/[^/]+\/([A-Za-z0-9_]+)$/,
      )?.[1] || ""
    );
  } catch {
    return "";
  }
}

export function rememberTemplate(url: string, method = "GET", body = ""): void {
  const op = operationName(url);
  if (!ALLOWED_TEMPLATE_OPS_RE.test(op)) {
    return;
  }
  try {
    const u = new URL(url, location.origin);
    const jsonBody =
      typeof body === "string" && body.startsWith("{")
        ? safeParseJsonObject(body)
        : null;
    const safeParams = redactSensitiveParams(
      Object.fromEntries(u.searchParams),
    );

    // Do not persist user search queries or pagination cursors when learning request shapes.
    if (op === "SearchTimeline") {
      const vars = safeParseJsonObject(safeParams.variables);
      vars.rawQuery = "";
      delete vars.cursor;
      safeParams.variables = JSON.stringify(vars);
    }
    if (jsonBody && isRecord(jsonBody.variables)) {
      delete jsonBody.transactionId;
    }

    const normalizedMethod = String(method).toUpperCase();
    const nextTemplate: RequestTemplate = {
      path: u.pathname,
      method: normalizedMethod,
      params: safeParams,
      features: isRecord(jsonBody?.features) ? jsonBody.features : null,
      readPayload:
        /^(ListByRestId|ListById|ListDetails|ListLookup)$/.test(op) &&
        normalizedMethod === "POST" &&
        isRecord(jsonBody?.variables) &&
        !/\bmutation\b/i.test(String(jsonBody?.query || ""))
          ? {
              variables: jsonBody.variables,
              features: jsonBody.features,
              queryId: jsonBody.queryId,
              operationName: jsonBody.operationName,
            }
          : null,
      queryId: String(jsonBody?.queryId || u.pathname.split("/")[4] || ""),
    };

    if (JSON.stringify(requestTemplates[op]) === JSON.stringify(nextTemplate)) {
      return;
    }
    requestTemplates[op] = nextTemplate;
    // Keep source features/variables for read templates without storing credentials.
    localStorage.setItem(API_TEMPLATES_KEY, JSON.stringify(requestTemplates));
    state.apiTemplates = Object.keys(requestTemplates);
    if (op === "ListByRestId") {
      scheduleNameRefresh(3000);
    }
  } catch {
    /* No-op */
  }
}

export function recordObservedRequest(
  url: string,
  method: string,
  _headers: unknown,
  body: string,
): void {
  const pathname = (() => {
    try {
      return new URL(url, location.origin).pathname;
    } catch {
      return "";
    }
  })();
  if (!pathname.startsWith("/i/api/")) {
    return;
  }
  rememberTemplate(url, method, body);
}

export let ingestQueue: Promise<void> = Promise.resolve();

export function initializeListsIngestQueue(): void {
  ingestQueue = Promise.resolve();
}

export let bridgeReady = false;

export function initializeListsBridgeReady(): void {
  bridgeReady = Boolean(useRuntime().state.network.ready);
}

export function initializeRodX_lists_158(): void {
  useRuntime().on("state", () => {
    bridgeReady = Boolean(useRuntime().state.network.ready);
    state.authReady = useRuntime().state.network.authReady;
    state.bridgeStatus = bridgeReady
      ? "Ponte única ativa"
      : useRuntime().state.network.error || "Conectando ponte única";
  });
}

export let bridgeRequest: (
  path: string,
  options: Record<string, unknown>,
) => Promise<Record<string, unknown>> = (path, options) => {
  if (!useRuntime().net) {
    return Promise.reject(new Error("Ponte de rede indisponível."));
  }
  return useRuntime().net.request(path, options);
};

export function initializeListsBridgeRequest(): void {
  bridgeRequest = (path, options) => {
    if (!useRuntime().net) {
      return Promise.reject(new Error("Ponte de rede indisponível."));
    }
    return useRuntime().net.request(path, options);
  };
}

export function initializeRodX_lists_160(): void {
  state.bridgeStatus = bridgeReady
    ? "Ponte única ativa"
    : "Conectando ponte única";
}

export function initializeRodX_lists_161(): void {
  state.authReady = useRuntime().state.network.authReady;
}

export function initializeRodX_lists_162(): void {
  useRuntime().net?.subscribe(
    (m: { url: string; method: string; body: string }) =>
      recordObservedRequest(m.url, m.method, null, m.body),
    (m: { payload?: unknown; url: string }) => {
      if (!m.payload || !listOperation(m.url)) {
        return;
      }
      // Serialize ingestion so newer authoritative names cannot be overtaken by stale writes.
      ingestQueue = ingestQueue
        .catch(() => {})
        .then(async () => {
          await ingestListResponse(m.payload, m.url);
          await ingestObservedTimeline(m.payload, m.url);
        });
    },
  );
}

export class InternalAPIError extends Error {
  status: number;
  retryAfter: number;

  constructor(message: string, status = 0, retryAfter = 0) {
    super(message);
    this.name = "InternalAPIError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export function initializeListsInternalAPIError(): void {
  // Kept for lifecycle bootstrap compatibility; InternalAPIError is initialized eagerly.
}

export async function requestInternal(
  path: string,
  {
    method = "GET",
    params = null,
    payload = null,
    form = null,
  }: {
    method?: string;
    params?: Record<string, unknown> | null;
    payload?: unknown;
    form?: unknown;
  } = {},
): Promise<unknown> {
  bridgeReady = Boolean(useRuntime().state.network.ready);
  if (!bridgeReady) {
    throw new InternalAPIError("Ponte de rede indisponível. Recarregue o X.");
  }
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin || !url.pathname.startsWith("/i/api/")) {
    throw new Error("Request fora da API interna desta origem.");
  }
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== null && value !== undefined) {
        url.searchParams.set(
          key,
          typeof value === "object" ? JSON.stringify(value) : String(value),
        );
      }
    }
  }
  const result = await bridgeRequest(url.pathname, {
    method,
    params: Object.fromEntries(url.searchParams),
    payload,
    form,
  });
  const retryHeader = String(result.retryAfter || "");
  const retryAfter = /^\d+$/.test(retryHeader)
    ? Number(retryHeader)
    : Math.max(
        0,
        Math.ceil(((Date.parse(retryHeader) || 0) - Date.now()) / 1000),
      );
  const status = Number(result.status || 0);
  const data = isRecord(result.data) ? result.data : null;
  const firstError =
    Array.isArray(data?.errors) && isRecord(data.errors[0])
      ? data.errors[0]
      : null;

  if (status === 429) {
    const cooldown = retryAfter || 900;
    sessionStorage.setItem(
      `${APP}:rate-low-until`,
      String(Date.now() + cooldown * 1000),
    );
    throw new InternalAPIError(
      "HTTP 429: limite do X atingido. Fila pausada.",
      429,
      cooldown,
    );
  }
  if (status === 401 || status === 403) {
    throw new InternalAPIError(
      `HTTP ${status}: sessão/permissão do X impede a ação.`,
      status,
    );
  }
  if (!status) {
    throw new InternalAPIError(
      String(result.error || "Erro de conexão na ponte de requests."),
    );
  }
  if (status < 200 || status >= 300) {
    throw new InternalAPIError(
      `HTTP ${status}: ${String(firstError?.message || data?.detail || "Falha da API").slice(0, 180)}`,
      status,
    );
  }
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    throw new InternalAPIError(
      String(firstError?.message || "Erro da API").slice(0, 180),
      status,
    );
  }
  if (
    result.remaining !== null &&
    result.remaining !== undefined &&
    Number(result.remaining) <= 1
  ) {
    const reset = Number(result.reset || 0);
    sessionStorage.setItem(
      `${APP}:rate-low-until`,
      String(reset ? reset * 1000 : Date.now() + 900_000),
    );
  }
  return result.data;
}

export function templateRequest(
  op: string,
  variables: Record<string, unknown> = {},
  omit: string[] = [],
): { path: string; params: Record<string, string> } {
  const t = requestTemplates[op];
  if (!t || t.method !== "GET") {
    throw new Error(
      `Não observei a operação ${op}. Abra uma vez a página correspondente no X para aprender a consulta.`,
    );
  }
  const params = { ...t.params };
  const base = safeParseJsonObject(params.variables);
  for (const key of omit) {
    delete base[key];
  }
  Object.assign(base, variables);
  params.variables = JSON.stringify(base);
  return {
    path: t.path,
    params,
  };
}

export function bottomCursor(data: unknown): string {
  for (const [node] of walkGraphqlObjects(data)) {
    const content = isRecord(node.content) ? node.content : null;
    const candidate = node.value ?? content?.value;
    if (
      (node.cursorType === "Bottom" ||
        /cursor-bottom/i.test(String(node.entryId || ""))) &&
      typeof candidate === "string"
    ) {
      return candidate;
    }
  }
  return "";
}

export async function syncListMembersApi(
  id: string,
  {
    maxPages = 8,
    manual = false,
  }: { maxPages?: number; manual?: boolean } = {},
): Promise<{ pages: number; complete: boolean }> {
  const t = requestTemplates.ListMembers;
  if (!t) {
    throw new Error(
      "Ainda não capturei a consulta ListMembers. Abra uma vez os membros de uma lista pelo próprio X.",
    );
  }
  const previousSync = (await getOne("lists", id))?.scannedAt;
  let cursor = manual ? "" : localStorage.getItem(memberCursorKey(id)) || "";
  let pages = 0;
  let complete = false;
  let lastCursor = "";
  const count = Math.max(1, Math.min(25, maxPages));

  for (let i = 0; i < count && !state.scanStopped; i++) {
    if (document.hidden) {
      break; // Safari suspends background timers and connections.
    }
    const baseVars = safeParseJsonObject(t.params.variables);
    const vars: Record<string, unknown> =
      "list_id" in baseVars ? { list_id: id } : { listId: id };
    if (cursor) {
      vars.cursor = cursor;
    }
    const r = templateRequest("ListMembers", vars, cursor ? [] : ["cursor"]);
    const data = await requestInternal(r.path, { params: r.params });
    await ingestListResponse(
      data,
      `${r.path}?${new URLSearchParams(r.params)}`,
    );
    pages++;
    state.scanCount = (await membersFor(id)).length;

    const next = bottomCursor(data);
    if (!next || next === cursor || next === lastCursor) {
      complete = true;
      localStorage.removeItem(memberCursorKey(id));
      break;
    }
    lastCursor = cursor;
    cursor = next;
    localStorage.setItem(memberCursorKey(id), cursor);

    const blocked = Number(
      sessionStorage.getItem(`${APP}:rate-low-until`) || 0,
    );
    if (blocked > Date.now()) {
      throw new Error(
        "O X informou que a cota de requests está quase esgotada. Coleta pausada.",
      );
    }
    if (i < count - 1) {
      await sleep(5000); // Avoid burst pagination.
    }
  }

  if (pages || previousSync) {
    await upsertList(id, {
      scannedAt: now(),
      scanComplete: complete,
    });
  }
  if (pages) {
    scheduleRefresh();
  }
  return { pages, complete };
}

export let directNameRefreshes: Map<string, Promise<unknown>> = new Map();

export function initializeListsDirectNameRefreshes(): void {
  directNameRefreshes = new Map();
}

export async function refreshListName(id: string) {
  const normalizedId = String(id || "");
  if (!validListId(normalizedId)) {
    throw new Error("ID de lista inválido.");
  }
  const existingTask = directNameRefreshes.get(normalizedId);
  if (existingTask) {
    return existingTask;
  }

  const task = (async () => {
    const op = (
      ["ListByRestId", "ListById", "ListDetails", "ListLookup"] as const
    ).find((name) => requestTemplates[name]);
    const template = op ? requestTemplates[op] : undefined;
    let error = "";
    let updated = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    if (template) {
      try {
        const vars =
          template.method === "POST"
            ? safeParseJsonObject(template.readPayload?.variables)
            : safeParseJsonObject(template.params.variables);
        const key = (["listId", "list_id", "list_id_str", "id"] as const).find(
          (k) => /^\d+$/.test(String(vars[k] || "")),
        );
        if (!key) {
          throw new Error(
            "A consulta observada não fornece variável segura para o ID.",
          );
        }

        const params = { ...template.params };
        const variables = { ...vars, [key]: normalizedId };
        const options: {
          method: string;
          params: Record<string, string>;
          payload?: Record<string, unknown>;
        } = { method: template.method, params };

        if (template.method === "POST" && template.readPayload) {
          options.payload = { ...template.readPayload, variables };
        } else {
          options.params.variables = JSON.stringify(variables);
        }

        const response = await Promise.race([
          requestInternal(template.path, options),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new InternalAPIError("Timeout de 18 segundos", 408)),
              RUNTIME_LIMITS.listsGraphql.refreshListNameDelayMs,
            );
          }),
        ]);

        // Require this ID's own metadata, even if the name has not changed.
        let evidence: ParsedListSummary | null = null;
        for (const [node, parent, path] of walkGraphqlObjects(response)) {
          const candidate = parseApiListObject(node, parent, path);
          if (candidate?.id === normalizedId && candidate.name) {
            evidence = candidate;
            break;
          }
        }

        await ingestListResponse(
          response,
          `${template.path}?${new URLSearchParams(params)}`,
        );
        if (evidence) {
          const current = await getOne("lists", normalizedId);
          await put("lists", {
            ...current,
            apiName: evidence.name,
            nameVerifiedAt: now(),
          });
          updated = true;
          useRuntime().emit("lists:names-ready");
        } else {
          error =
            "A resposta não contém nome válido associado ao ID desta lista.";
        }
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause);
      } finally {
        clearTimeout(timer);
      }
    } else {
      error =
        "Abra uma lista no X para aprender uma consulta real de metadados.";
    }

    await refresh();
    return { updated, error, current: await getOne("lists", normalizedId) };
  })().finally(() => directNameRefreshes.delete(normalizedId));

  directNameRefreshes.set(normalizedId, task);
  return task;
}

// TODO(extract): Migrate `showListNameDialog` from imperative `useRuntime().menu.open` fields/actions
// to a shadcn/Radix Dialog or Vaul Drawer inside the Shadow DOM UI once the shared modal
// primitive is wired into this script (Rules 1, 4, 5 & Section 10).
export async function showListNameDialog(
  id: string,
  refreshFirst = true,
): Promise<void> {
  const current = await getOne("lists", id);
  if (!current) {
    throw new Error("Lista não encontrada.");
  }
  let outcome: { current: unknown; error: string; updated: boolean } = {
    current,
    error: "",
    updated: false,
  };
  if (refreshFirst) {
    outcome = (await refreshListName(id)) as typeof outcome;
  }
  const row = (outcome.current || current) as Record<string, unknown>;
  const label = `${displayListName(row)} · ID ${id}`;
  const source = row.alias
    ? "Alias local"
    : String(row.nameSource || "pendente");

  useRuntime().menu.open({
    id: `rodx-list-name-${id}`,
    title: outcome.updated ? "Nome atualizado no X" : "Nome da lista",
    description:
      `${label}. Origem: ${source}. Evidência: ${String(row.nameVerifiedAt || row.nameObservedAt || "pendente")}. ` +
      `${outcome.error || "O alias local nunca renomeia a lista no X."}`,
    fields: [
      {
        type: "text",
        name: "alias",
        label: "Definir nome manualmente (alias local)",
        value: String(row.alias || ""),
        placeholder: "Ex.: 🎬 Favoritas",
      },
    ],
    actions: [
      {
        id: "save",
        label: "Salvar alias",
        role: "submit",
        handler: async (ctx: { values: { alias: string } }) => {
          const alias = cleanListName(ctx.values.alias);
          if (!alias) {
            throw new Error("Informe um nome válido, inclusive emoji.");
          }
          await upsertList(id, { name: alias, nameSource: "manual" });
          await refresh();
        },
      },
      {
        id: "restore",
        label: "Restaurar nome automático",
        role: "custom",
        handler: async () => {
          const record = await getOne("lists", id);
          await put("lists", {
            ...record,
            alias: "",
            aliasAt: now(),
            syncedAt: now(),
          });
          await refresh();
          useRuntime().emit("lists:names-ready");
        },
      },
      { id: "close", label: "Fechar", role: "cancel" },
    ],
  });
}

export let nameRefreshTimes: Map<string, number> = new Map();

export function initializeListsNameRefreshTimes(): void {
  nameRefreshTimes = new Map();
}

export let nameRefreshTimer: ReturnType<typeof setTimeout> | null = null;

export function initializeListsNameRefreshTimer(): void {
  if (nameRefreshTimer) {
    clearTimeout(nameRefreshTimer);
  }
  nameRefreshTimer = null;
}

export let nameRefreshBusy = false;

export function initializeListsNameRefreshBusy(): void {
  nameRefreshBusy = false;
}

export function scheduleNameRefresh(delay = 7000): void {
  if (
    nameRefreshTimer ||
    nameRefreshBusy ||
    document.hidden ||
    !settings.autoSyncApi
  ) {
    return;
  }
  nameRefreshTimer = setTimeout(() => {
    nameRefreshTimer = null;
    refreshPendingListNames().catch((e: unknown) =>
      console.debug(
        "[X Lists Studio] Name refresh:",
        e instanceof Error ? e.message : e,
      ),
    );
  }, delay);
}

export async function refreshPendingListNames(): Promise<void> {
  const t = requestTemplates.ListByRestId;
  if (
    nameRefreshBusy ||
    !t ||
    document.hidden ||
    !settings.autoSyncApi ||
    (!bridgeReady && (!sessionAuth.authorization || !csrfCookie()))
  ) {
    return;
  }
  const base = safeParseJsonObject(t.params.variables);
  const key = resolveListIdKey(base);
  if (!key) {
    return; // Do not invent a GraphQL request shape.
  }
  const blocked = Number(sessionStorage.getItem(`${APP}:rate-low-until`) || 0);
  if (blocked > Date.now()) {
    return;
  }

  const rawLedger: unknown = loadJSON(NAME_REFRESH_LEDGER_KEY, []);
  const ledger = (Array.isArray(rawLedger) ? rawLedger : []).filter(
    (x): x is number =>
      typeof x === "number" &&
      Number.isFinite(x) &&
      Date.now() - x < 86_400_000,
  );
  const lastHour = ledger.filter((x) => Date.now() - x < 3_600_000).length;
  if (lastHour >= 12 || ledger.length >= 40) {
    return;
  }

  const lists: Array<{ id: string; nameVerifiedAt?: string }> =
    await getAll("lists");
  const target = lists
    .filter(
      (l) =>
        validListId(l.id) &&
        (!l.nameVerifiedAt ||
          !Number.isFinite(Date.parse(l.nameVerifiedAt)) ||
          Date.now() - Date.parse(l.nameVerifiedAt) > 86_400_000) &&
        Date.now() - (nameRefreshTimes.get(l.id) || 0) > 1_800_000,
    )
    .sort(
      (a, b) =>
        (a.nameVerifiedAt ? Date.parse(a.nameVerifiedAt) : 0) -
        (b.nameVerifiedAt ? Date.parse(b.nameVerifiedAt) : 0),
    )[0];

  if (!target) {
    return;
  }

  nameRefreshBusy = true;
  nameRefreshTimes.set(target.id, Date.now());
  ledger.push(Date.now());
  localStorage.setItem(NAME_REFRESH_LEDGER_KEY, JSON.stringify(ledger));

  try {
    const request = templateRequest("ListByRestId", { [key]: target.id });
    const data = await requestInternal(request.path, {
      params: request.params,
    });
    await ingestListResponse(
      data,
      `${request.path}?${new URLSearchParams(request.params)}`,
    );
  } catch (err) {
    const status = err instanceof InternalAPIError ? err.status : 0;
    if (status === 429 || status === 401 || status === 403) {
      return;
    }
    console.debug(
      "[X Lists Studio] List metadata unavailable:",
      err instanceof Error ? err.message : err,
    );
  } finally {
    nameRefreshBusy = false;
    if (!document.hidden) {
      scheduleNameRefresh(18_000);
    }
  }
}

export let autoReadTimes: Map<string, number> = new Map();

export function initializeListsAutoReadTimes(): void {
  autoReadTimes = new Map();
}

export let autoSyncBusy = false;

export function initializeListsAutoSyncBusy(): void {
  autoSyncBusy = false;
}

export async function tryAutoRead(): Promise<void> {
  if (
    !settings.autoSyncApi ||
    autoSyncBusy ||
    document.hidden ||
    state.scan ||
    queueRunning
  ) {
    return;
  }
  const id = routeListId();
  if (!id || (!bridgeReady && (!sessionAuth.authorization || !csrfCookie()))) {
    return;
  }
  const last = autoReadTimes.get(id) || 0;
  if (Date.now() - last < 1_800_000) {
    return;
  }
  autoReadTimes.set(id, Date.now());
  autoSyncBusy = true;

  try {
    const listByRestTemplate = requestTemplates.ListByRestId;
    if (listByRestTemplate) {
      const vars = safeParseJsonObject(listByRestTemplate.params.variables);
      const key = resolveListIdKey(vars);
      if (key) {
        const r = templateRequest("ListByRestId", { [key]: id });
        await ingestListResponse(
          await requestInternal(r.path, { params: r.params }),
          `${r.path}?${new URLSearchParams(r.params)}`,
        );
      }
    }
    if (requestTemplates.ListMembers) {
      await syncListMembersApi(id, { maxPages: 2 });
    }
  } catch (err) {
    console.debug(
      "[X Lists Studio] Leitura interna indisponível:",
      err instanceof Error ? err.message : err,
    );
  } finally {
    autoSyncBusy = false;
  }
}
