import { findListImage } from "./list-image";
import { emitSocialAction } from "./social-events";
import { enqueueMutation, deferMutations } from "./mutation-queue";
import { readXCooldown, deferXCooldown, xRateLimitUntil } from "./x-rate-limit";
import { profileHandle } from "./profile-resolver";
import { parseRelayUsers } from "./relay-users";
import { parseRelayLists } from "./relay-lists";
import {
  RELAY_LIST_VARIABLES,
  isEnabledOperation,
  GQL_FEATURES,
} from "./graphql-catalog";
import {
  observeOperation,
  resolveOperation,
  invalidateOperation,
} from "./graphql-registry";
import { debug } from "./debug";
import { accountId, type List, type Member } from "./list-cache";

type Obj = Record<string, unknown>;
type Operation = { id: string; features: Record<string, boolean> };

const obj = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {};

const ALLOWED_ORIGINS = new Set([
  "https://x.com",
  "https://api.x.com",
  "https://twitter.com",
  "https://api.twitter.com",
]);

const RELAY_OPERATIONS = new Set([
  "listsManagementQuery",
  "listMembersQuery",
  "UserByScreenName",
  "listAddMemberSlotQuery",
  "likesQuery",
]);

const MINIMAL_WRITE_BODY_OPERATIONS = new Set([
  "CreateRetweet",
  "retweetButtonUnretweetMutation",
  "ListMemberAdd",
  "setListMembershipRemoveMutation",
]);

// ============================================================================
// 🚨 AGENT: REFATORAÇÃO CRÍTICA — QUEBRAR `list-api.ts` 🚨
// Motivo: Este arquivo concentra 4 camadas distintas:
//   1. Bootstrap/discovery de bearer & queryIds (`./graphql-bootstrap.ts`)
//   2. Cliente HTTP GraphQL + rate limit + validação (`./graphql-client.ts`)
//   3. Leituras/paginação de listas, membros e likes (`./list-queries.ts`)
//   4. Mutações sociais (add/remove/repost) (`./list-mutations.ts`)
// ============================================================================

function assertRateLimit() {
  const remaining = readXCooldown(accountId()) - Date.now();
  if (remaining > 0)
    throw Error(
      "X temporariamente limitado. Aguarde " +
        Math.ceil(remaining / 1000) +
        " segundos",
    );
}

let cachedClient:
  | {
      bearer: string;
      ops: Map<string, Operation>;
    }
  | undefined;

// ============================================================================
// 🚨 AGENT: EXTRAIR `bootstrap` PARA `./graphql-bootstrap.ts` 🚨
// ============================================================================
async function bootstrap(
  requiredOperation: string | undefined,
  signal: AbortSignal,
) {
  signal.throwIfAborted();
  const urls = [
    ...new Set([
      ...Array.from(document.scripts, (s) => s.src),
      ...performance.getEntriesByType("resource").map((e) => e.name),
    ]),
  ]
    .filter((s) => {
      try {
        const u = new URL(s);
        return (
          u.origin === "https://abs.twimg.com" &&
          /\.m?js$/.test(u.pathname) &&
          !u.search &&
          !u.hash
        );
      } catch {
        return false;
      }
    })
    .sort((a, b) => Number(b.includes("/main.")) - Number(a.includes("/main.")))
    .slice(0, 96);

  const ops = new Map<string, Operation>();
  let bearer = "";

  for (let i = 0; i < urls.length; i += 4) {
    signal.throwIfAborted();
    const texts = await Promise.all(
      urls.slice(i, i + 4).map(async (u) => {
        try {
          const r = await fetch(u, {
            credentials: "omit",
            signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
          });
          debug(
            "graphql-bootstrap",
            r.ok ? "ok" : "error",
            u,
            "HTTP " + r.status,
          );
          return r.ok ? await r.text() : "";
        } catch (e) {
          debug("graphql-bootstrap", "error", u, String(e));
          return "";
        }
      }),
    );

    for (const code of texts) {
      bearer ||= code.match(/AAAA[A-Za-z0-9%_-]{70,250}/)?.[0] ?? "";
      for (const m of code.matchAll(
        /["']?queryId["']?\s*:\s*["']([\w-]{8,64})["']\s*,\s*["']?operationName["']?\s*:\s*["']([A-Za-z][A-Za-z0-9_]*)["']/g,
      )) {
        const flags =
          code
            .slice(m.index, m.index + 5000)
            .match(/["']?featureSwitches["']?\s*:\s*\[([^\]]*)\]/)?.[1] ?? "";
        ops.set(m[2], {
          id: m[1],
          features: Object.fromEntries(
            [...flags.matchAll(/["']([^"']+)["']/g)].map((x) => [
              x[1],
              (GQL_FEATURES as Record<string, boolean>)[x[1]] ?? false,
            ]),
          ),
        });
      }
    }

    signal.throwIfAborted();
    if (bearer && (!requiredOperation || ops.has(requiredOperation))) {
      break;
    }
  }

  debug(
    "graphql-bootstrap",
    ops.size ? "ok" : "miss",
    "operation discovery",
    [...ops.keys()].join(", "),
  );

  for (const [operation, op] of ops)
    observeOperation({
      operation,
      queryId: op.id,
      method: "UNKNOWN",
      features: op.features,
      at: Date.now(),
      source: "bundle",
      verified: false,
    });

  if (!bearer)
    throw Error(
      "Cliente X indisponível: nenhum cliente encontrado nos " +
        urls.length +
        " scripts carregados",
    );

  return { bearer, ops };
}

function validateResponse(data: Obj, name: string) {
  if (Array.isArray(data.errors) && data.errors.length) {
    const codes = data.errors.map((error: unknown) => {
      const code = obj(error).code ?? obj(obj(error).extensions).code;
      return typeof code === "number" ? String(code) : "desconhecido";
    });
    throw Error(`X GraphQL ${name}: códigos ${codes.join(", ")}`);
  }
  if (!data.data) throw Error("X não confirmou " + name + ": data ausente");
  return data;
}

// ============================================================================
// 🚨 AGENT: EXTRAIR `request` E `requestDirect` PARA `./graphql-client.ts` 🚨
// ============================================================================
async function request(
  name: string,
  variables: Obj,
  signal: AbortSignal,
  write = false,
  guard?: () => void,
) {
  assertRateLimit();
  return enqueueMutation(
    signal,
    () => requestDirect(name, variables, signal, write, guard),
    name,
  );
}

async function requestDirect(
  name: string,
  variables: Obj,
  signal: AbortSignal,
  write: boolean,
  guard?: () => void,
) {
  signal.throwIfAborted();
  assertRateLimit();

  if (!isEnabledOperation(name, write ? "POST" : "GET"))
    throw Error("Operação desativada: " + name);

  const account = accountId();
  if (!account) throw Error("Sessão indisponível");

  const observed = await resolveOperation(name, write ? "POST" : "GET");
  signal.throwIfAborted();

  if (write && (!observed?.endpoint || observed.source !== "network")) {
    throw Error("Mutação nativa ainda não descoberta");
  }

  let client = cachedClient;
  if (!client || (!observed && !client.ops.has(name))) {
    const discovered = await bootstrap(observed ? undefined : name, signal);
    signal.throwIfAborted();
    if (account !== accountId()) throw Error("Conta alterada");

    client = {
      bearer: discovered.bearer,
      ops: new Map([...(cachedClient?.ops ?? []), ...discovered.ops]),
    };
    cachedClient = client;
  }

  signal.throwIfAborted();
  if (account !== accountId()) throw Error("Conta alterada");

  const op = observed
    ? { id: observed.queryId, features: observed.features }
    : client.ops.get(name);

  if (!op) {
    cachedClient = undefined;
    throw Error("Operação indisponível: " + name);
  }

  const csrf = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/)?.[1];
  if (!csrf) throw Error("Sessão indisponível");

  const relay = RELAY_OPERATIONS.has(name);

  const url = observed?.endpoint
    ? new URL(observed.endpoint)
    : relay
      ? new URL("/graphql/" + op.id + "/" + name, "https://api.x.com")
      : new URL("/i/api/graphql/" + op.id + "/" + name, location.origin);

  const allowedPaths = [
    "/graphql/" + op.id + "/" + name,
    "/i/api/graphql/" + op.id + "/" + name,
  ];

  if (
    !ALLOWED_ORIGINS.has(url.origin) ||
    !allowedPaths.includes(url.pathname) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error("Endpoint GraphQL inválido");

  const requestVariables = relay
    ? { ...variables, ...observed?.relayFlags }
    : variables;

  signal.throwIfAborted();
  if (account !== accountId()) throw Error("Conta alterada");

  if (!write) {
    url.searchParams.set("variables", JSON.stringify(requestVariables));
    if (!relay) url.searchParams.set("features", JSON.stringify(op.features));
  }

  debug("graphql", "attempt", url.pathname, write ? "POST" : "GET");
  assertRateLimit();
  guard?.();

  const response = await fetch(url, {
    method: write ? "POST" : "GET",
    credentials: url.origin === location.origin ? "same-origin" : "include",
    redirect: "error",
    signal,
    headers: {
      authorization: "Bearer " + client.bearer,
      "x-csrf-token": decodeURIComponent(csrf),
      "x-twitter-active-user": "yes",
      "x-twitter-auth-type": "OAuth2Session",
      "content-type": "application/json",
    },
    ...(write
      ? {
          body: JSON.stringify(
            MINIMAL_WRITE_BODY_OPERATIONS.has(name)
              ? { variables: requestVariables, queryId: op.id }
              : {
                  variables: requestVariables,
                  features: op.features,
                  queryId: op.id,
                },
          ),
        }
      : {}),
  });

  debug(
    "graphql",
    response.ok ? "ok" : "error",
    url.pathname,
    "HTTP " + response.status,
  );

  const until = xRateLimitUntil(
    response.status,
    response.headers.get("x-rate-limit-remaining"),
    response.headers.get("x-rate-limit-reset"),
    response.headers.get("Retry-After"),
  );
  if (until > Date.now()) {
    deferXCooldown(account, until);
    deferMutations(until);
  }
  if (response.status === 429) assertRateLimit();

  if (!response.ok) {
    if (
      [400, 404, 410].includes(response.status) ||
      (name === "likesQuery" && response.status === 422)
    ) {
      invalidateOperation(name, op.id);
      cachedClient = undefined;
    }
    if (name === "likesQuery" && response.status === 422) {
      throw Error(
        "X HTTP 422: contrato de likes rejeitado. Retome após redescobrir a operação",
      );
    }
    throw Error("X HTTP " + response.status);
  }

  const data = validateResponse(obj(await response.json()), name);
  if (account !== accountId()) throw Error("Conta alterada");

  observeOperation({
    operation: name,
    queryId: op.id,
    method: write ? "POST" : "GET",
    features: op.features,
    endpoint: url.origin + url.pathname,
    relayFlags: observed?.relayFlags,
    at: Date.now(),
    source: "network",
    verified: true,
  });
  return data;
}

export async function fetchLikesPage(
  count: number,
  cursor: string | undefined,
  signal: AbortSignal,
) {
  const userId = accountId();
  if (!/^\d+$/.test(userId)) throw Error("Sessão indisponível");
  if (!Number.isInteger(count) || count < 1 || count > 20)
    throw Error("Quantidade por página inválida");
  return request(
    "likesQuery",
    {
      userId,
      count,
      cursor: cursor ?? null,
    },
    signal,
  );
}

export async function ownedLists(signal: AbortSignal): Promise<List[]> {
  const account = accountId();
  if (!account) throw Error("Sessão indisponível");
  const { lists } = await listSlotsById(account, account, signal);
  if (account !== accountId()) throw Error("Conta alterada");
  return lists;
}

export async function fetchMembers(
  listId: string,
  signal: AbortSignal,
): Promise<Member[]> {
  return fetchRelayUsers(listId, signal);
}

export async function addMember(
  listId: string,
  userId: string,
  signal: AbortSignal,
  guard?: () => void,
) {
  if (!/^\d+$/.test(listId) || !/^\d+$/.test(userId))
    throw Error("ID inválido");
  const result = await request(
    "ListMemberAdd",
    { listId, userId },
    signal,
    true,
    guard,
  );
  if (typeof obj(obj(result.data).list_member_add_v4).__typename !== "string")
    throw Error("Inclusão não confirmada; verifique antes de repetir");
  emitSocialAction({ action: "add-to-list", listId, userId });
  void import("./mosaico-coordinator")
    .then(({ enqueueMosaicoList }) => enqueueMosaicoList(listId))
    .catch(() => {});
}

export async function resolveUser(handle: string, signal: AbortSignal) {
  if (!/^[a-zA-Z0-9_]{1,15}$/.test(handle)) throw Error("Usuário inválido");
  const raw = await request(
    "UserByScreenName",
    {
      screenName: handle,
      withIdentity: true,
      __relay_internal__pv__xclientsfeaturesappviewercansendmoneyrelayprovider: false,
      __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: true,
    },
    signal,
  );
  const user = obj(obj(obj(raw.data).user_result_by_screen_name).result);
  const name = obj(user.core).screen_name ?? obj(user.legacy).screen_name;
  if (
    typeof name !== "string" ||
    name.toLowerCase() !== handle.toLowerCase() ||
    typeof user.rest_id !== "string" ||
    !/^\d+$/.test(user.rest_id)
  )
    throw Error("Identidade não confirmada");
  return user.rest_id;
}

export async function relayLists(signal: AbortSignal, initialCursor?: string) {
  const account = accountId();
  if (!account) throw Error("Sessão indisponível");
  const found = new Map<
    string,
    ReturnType<typeof parseRelayLists>["lists"][number]
  >();
  const seen = new Set<string>();
  let cursor = initialCursor;

  for (let i = 0; i < 40; i++) {
    signal.throwIfAborted();
    if (account !== accountId()) throw Error("Conta alterada");

    const raw = await request(
      "listsManagementQuery",
      {
        ...RELAY_LIST_VARIABLES,
        ...(cursor ? { cursor } : {}),
      },
      signal,
    );

    signal.throwIfAborted();
    if (account !== accountId()) throw Error("Conta alterada");

    const page = parseRelayLists(raw, account);
    for (const list of page.lists) found.set(list.id, list);

    if (!page.terminated && !page.cursor)
      throw Error("Paginação de listas incompleta");
    if (page.terminated) {
      const lists = [...found.values()];

      // Resolve only the current account, never every external owner.
      const handle = profileHandle();

      if (
        handle &&
        lists.some(
          (l) =>
            l.ownership === "unknown" &&
            l.ownerHandle?.toLowerCase() === handle.toLowerCase(),
        )
      ) {
        let identity: string | undefined;

        try {
          identity = await resolveUser(handle, signal);
        } catch (error) {
          signal.throwIfAborted();
          debug("lists", "error", "owner verification", String(error));
        }

        signal.throwIfAborted();
        if (account !== accountId()) throw Error("Conta alterada");

        if (identity === account) {
          for (const list of lists) {
            if (
              list.ownership === "unknown" &&
              list.ownerHandle?.toLowerCase() === handle.toLowerCase()
            ) {
              list.ownership = "owned";
              list.ownerId = account;
            }
          }
        }
      }

      return lists;
    }
    if (!page.cursor) throw Error("Cursor ausente");
    if (seen.has(page.cursor)) throw Error("Cursor Relay repetido");
    seen.add(page.cursor);
    cursor = page.cursor;
  }
  throw Error("Limite de páginas Relay atingido");
}

// Read only the explicit Relay user timeline contract.
export async function fetchRelayUsers(
  listId: string,
  signal: AbortSignal,
): Promise<Member[]> {
  if (!/^\d+$/.test(listId)) throw Error("Lista inválida");

  const account = accountId();
  if (!account) throw Error("Sessão indisponível");

  const operation = "listMembersQuery";
  const found = new Map<string, Member>();
  const seen = new Set<string>();
  let cursor: string | undefined;

  while (true) {
    signal.throwIfAborted();
    if (account !== accountId()) throw Error("Conta alterada");

    const raw = await request(
      operation,
      {
        ...RELAY_LIST_VARIABLES,
        listId,
        ...(cursor ? { cursor } : {}),
      },
      signal,
    );

    const result = parseRelayUsers(raw, listId);
    for (const member of result.members) found.set(member.userId!, member);

    if (result.terminated) return [...found.values()];

    if (!result.cursor) {
      throw Error("Paginação Relay incompleta: encerramento não confirmado");
    }

    if (seen.has(result.cursor)) throw Error("Cursor Relay repetido");

    seen.add(result.cursor);
    cursor = result.cursor;
  }
}

export async function setRepost(
  tweetId: string,
  repost: boolean,
  signal: AbortSignal,
) {
  if (!/^\d+$/.test(tweetId)) throw Error("Tweet inválido");
  const account = accountId();
  if (!/^\d+$/.test(account)) {
    throw Error("Conta indisponível");
  }

  const name = repost ? "CreateRetweet" : "retweetButtonUnretweetMutation";
  const result = await request(
    name,
    repost ? { tweetId, engagementRequest: null } : { tweetId },
    signal,
    true,
  );
  const payload = obj(result.data)[repost ? "create_retweet" : "unretweet"];
  if (!payload || typeof payload !== "object")
    throw Error("Repost não confirmado");
  signal.throwIfAborted();
  if (account !== accountId()) {
    throw Error("Conta alterada");
  }

  emitSocialAction({ action: repost ? "retweet" : "unretweet", tweetId });
}

export async function removeMember(
  listId: string,
  userId: string,
  signal: AbortSignal,
  guard?: () => void,
) {
  if (!/^\d+$/.test(listId) || !/^\d+$/.test(userId))
    throw Error("ID inválido");
  const result = await request(
    "setListMembershipRemoveMutation",
    { listId, userId },
    signal,
    true,
    guard,
  );
  if (typeof obj(obj(result.data).list_member_remove_v3).id !== "string")
    throw Error("Remoção não confirmada");
  emitSocialAction({ action: "remove-from-list", listId, userId });
  void import("./mosaico-coordinator")
    .then(({ enqueueMosaicoList }) => enqueueMosaicoList(listId))
    .catch(() => {});
}

export async function profileListSlots(
  handle: string,
  signal: AbortSignal,
): Promise<{
  lists: List[];
  memberships: List[];
  userId: string;
}> {
  const viewerId = accountId();
  if (!viewerId) throw Error("Sessão indisponível");
  const userId = await resolveUser(handle, signal);

  signal.throwIfAborted();

  if (viewerId !== accountId()) throw Error("Conta alterada");

  const slots = await listSlotsById(userId, viewerId, signal);

  signal.throwIfAborted();

  if (viewerId !== accountId()) throw Error("Conta alterada");

  return { ...slots, userId };
}

async function listSlotsById(
  userId: string,
  viewerId: string,
  signal: AbortSignal,
): Promise<{ lists: List[]; memberships: List[] }> {
  if (!/^\d+$/.test(userId) || !/^\d+$/.test(viewerId))
    throw Error("Identidade numérica obrigatória");
  const found = new Map<string, List>();
  const memberships = new Map<string, List>();
  const seen = new Set<string>();
  let cursor: string | null = null;
  while (true) {
    signal.throwIfAborted();
    if (viewerId !== accountId()) throw Error("Conta alterada");
    const raw = await request(
      "listAddMemberSlotQuery",
      {
        cursor,
        userId,
        viewerId,
        __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: true,
      },
      signal,
    );
    const slice = obj(
      obj(obj(obj(raw.data).user_result_by_rest_id).result).ownerships_slice,
    );
    if (!Array.isArray(slice.items))
      throw Error("Listas do perfil não confirmadas");
    for (const item of slice.items) {
      const list = obj(obj(item).list);
      if (
        typeof list.is_member === "boolean" &&
        typeof list.rest_id === "string" &&
        /^\d+$/.test(list.rest_id) &&
        typeof list.name === "string"
      ) {
        const row: List = {
          id: list.rest_id,
          name: list.name,
          ownerId: viewerId,
          memberCount:
            typeof list.member_count === "number" &&
            Number.isSafeInteger(list.member_count) &&
            list.member_count >= 0
              ? list.member_count
              : undefined,
          image:
            findListImage(list.custom_banner_media_results) ??
            findListImage(list.default_banner_media),
          ownership: "owned",
        };
        found.set(row.id, row);
        if (list.is_member) memberships.set(row.id, row);
      }
    }
    const info = obj(slice.slice_info);
    const next = info.next_cursor ?? info.nextCursor;
    if (typeof next !== "string" || !next) {
      if (info.has_next_page === true || info.hasNextPage === true)
        throw Error("Paginação não confirmada");
      signal.throwIfAborted();
      if (viewerId !== accountId()) throw Error("Conta alterada");
      return {
        lists: [...found.values()],
        memberships: [...memberships.values()],
      };
    }
    if (seen.has(next)) throw Error("Cursor repetido");
    seen.add(next);
    cursor = next;
  }
}

export async function hasOwnedListMember(
  listId: string,
  userId: string,
  signal: AbortSignal,
): Promise<boolean> {
  const viewerId = accountId();
  if (!/^\d+$/.test(listId) || !/^\d+$/.test(userId) || !viewerId) {
    throw Error("Identidade inválida");
  }
  const { lists, memberships } = await listSlotsById(userId, viewerId, signal);
  if (!lists.some((list) => list.id === listId)) {
    throw Error("Lista própria não confirmada");
  }
  if (accountId() !== viewerId) throw Error("Conta alterada");
  return memberships.some((list) => list.id === listId);
}

export async function profileMemberships(
  handle: string,
  signal: AbortSignal,
): Promise<List[]> {
  return (await profileListSlots(handle, signal)).memberships;
}

export async function mosaicoListCatalog(signal: AbortSignal) {
  const account = accountId();
  if (!account) throw Error("Sessão indisponível");
  const { lists } = await listSlotsById(account, account, signal);
  if (account !== accountId()) throw Error("Conta alterada");
  if (!lists.length)
    throw Error("Consulta nativa retornou zero listas; fila preservada");
  return lists.map((list) => ({
    ...list,
    ownerId: account,
    ownership: "owned" as const,
  }));
}
