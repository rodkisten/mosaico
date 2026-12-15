import { parseRelayLists } from './relay-lists';
import { RELAY_LIST_VARIABLES } from './graphql-catalog';
import { isEnabledOperation, GQL_FEATURES } from './graphql-catalog';
import { observeOperation, resolveOperation, invalidateOperation } from './graphql-registry';
import { debug } from './debug';
import { accountId, type List, type Member } from './list-cache';
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
function* objects(root: unknown): Generator<Obj> {
  const queue = [root];
  for (let i = 0; i < queue.length && i < 30000; i++) {
    const v = queue[i];
    if (!v || typeof v !== 'object') continue;
    if (!Array.isArray(v)) yield obj(v);
    for (const child of Object.values(v))
      if (child && typeof child === 'object' && queue.length < 30000) queue.push(child);
  }
}
type Operation = { id: string; features: Record<string, boolean> };
let pending: Promise<{ bearer: string; ops: Map<string, Operation> }> | undefined;
async function bootstrap() {
  const urls = [
    ...new Set([
      ...Array.from(document.scripts, (s) => s.src),
      ...performance.getEntriesByType('resource').map((e) => e.name),
    ]),
  ]
    .filter((s) => {
      try {
        const u = new URL(s);
        return (
          u.origin === 'https://abs.twimg.com' && /\.m?js$/.test(u.pathname) && !u.search && !u.hash
        );
      } catch {
        return false;
      }
    })
    .sort((a, b) => Number(b.includes('/main.')) - Number(a.includes('/main.')))
    .slice(0, 48);
  const ops = new Map<string, Operation>();
  let bearer = '';
  for (let i = 0; i < urls.length; i += 4) {
    const texts = await Promise.all(
      urls.slice(i, i + 4).map(async (u) => {
        try {
          const r = await fetch(u, { credentials: 'omit', signal: AbortSignal.timeout(8000) });
          debug('graphql-bootstrap', r.ok ? 'ok' : 'error', u, 'HTTP ' + r.status);
          return r.ok ? await r.text() : '';
        } catch (e) {
          debug('graphql-bootstrap', 'error', u, String(e));
          return '';
        }
      }),
    );
    for (const code of texts) {
      bearer ||= code.match(/AAAA[A-Za-z0-9%_-]{70,250}/)?.[0] ?? '';
      for (const m of code.matchAll(
        /["']?queryId["']?\s*:\s*["']([\w-]{8,64})["']\s*,\s*["']?operationName["']?\s*:\s*["']([A-Za-z][A-Za-z0-9_]*)["']/g,
      )) {
        const flags =
          code
            .slice(m.index, m.index + 5000)
            .match(/["']?featureSwitches["']?\s*:\s*\[([^\]]*)\]/)?.[1] ?? '';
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
  }
  debug(
    'graphql-bootstrap',
    ops.size ? 'ok' : 'miss',
    'operation discovery',
    [...ops.keys()].join(', '),
  );
  for (const [operation, op] of ops)
    observeOperation({
      operation,
      queryId: op.id,
      method: 'UNKNOWN',
      features: op.features,
      at: Date.now(),
      source: 'bundle',
      verified: false,
    });
  if (!bearer) throw Error('Cliente X indisponível');
  return { bearer, ops };
}
function validateResponse(data: Obj, name: string) {
  if (!data.data || (Array.isArray(data.errors) && data.errors.length))
    throw Error('X não confirmou ' + name);
  return data;
}
async function request(name: string, variables: Obj, signal: AbortSignal, write = false) {
  if (
    !(name === 'listsManagementQuery' && !write) &&
    !isEnabledOperation(name, write ? 'POST' : 'GET')
  )
    throw Error('Operação desativada: ' + name);
  const account = accountId();
  if (!account) throw Error('Sessão indisponível');
  const client = await (pending ??= bootstrap().catch((e) => {
    pending = undefined;
    throw e;
  }));
  signal.throwIfAborted();
  if (account !== accountId()) throw Error('Conta alterada');
  const observed = await resolveOperation(name, write ? 'POST' : 'GET');
  if (name === 'listsManagementQuery' && !observed)
    throw Error('Abra a página nativa de listas para capturar o contrato Relay');
  const op = observed
    ? { id: observed.queryId, features: observed.features }
    : client.ops.get(name);
  if (!op) {
    pending = undefined;
    throw Error('Operação indisponível: ' + name);
  }
  const csrf = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/)?.[1];
  if (!csrf) throw Error('Sessão indisponível');
  const url = new URL('/i/api/graphql/' + op.id + '/' + name, location.origin);
  if (!write) {
    url.searchParams.set('variables', JSON.stringify(variables));
    if (name !== 'listsManagementQuery')
      url.searchParams.set('features', JSON.stringify(op.features));
  }
  debug('graphql', 'attempt', url.pathname, write ? 'POST' : 'GET');
  const response = await fetch(url, {
    method: write ? 'POST' : 'GET',
    credentials: 'same-origin',
    signal,
    headers: {
      authorization: 'Bearer ' + client.bearer,
      'x-csrf-token': decodeURIComponent(csrf),
      'x-twitter-active-user': 'yes',
      'x-twitter-auth-type': 'OAuth2Session',
      'content-type': 'application/json',
    },
    ...(write
      ? { body: JSON.stringify({ variables, features: op.features, queryId: op.id }) }
      : {}),
  });
  debug('graphql', response.ok ? 'ok' : 'error', url.pathname, 'HTTP ' + response.status);
  if (!response.ok) {
    if ([400, 404, 410].includes(response.status)) {
      invalidateOperation(name, op.id);
      pending = undefined;
    }
    throw Error('X HTTP ' + response.status);
  }
  const data = validateResponse(obj(await response.json()), name);
  if (account !== accountId()) throw Error('Conta alterada');
  observeOperation({
    operation: name,
    queryId: op.id,
    method: write ? 'POST' : 'GET',
    features: op.features,
    at: Date.now(),
    source: 'network',
    verified: true,
  });
  return data;
}
async function* pages(name: string, variables: Obj, signal: AbortSignal) {
  const seen = new Set<string>();
  let cursor = '';
  for (let i = 0; i < 40; i++) {
    const data = await request(name, { ...variables, ...(cursor ? { cursor } : {}) }, signal);
    yield data;
    const next = [...objects(data)].find(
      (x) => x.cursorType === 'Bottom' && typeof x.value === 'string',
    )?.value;
    if (typeof next !== 'string' || !next) return;
    if (seen.has(next)) throw Error('Cursor repetido');
    seen.add(next);
    cursor = next;
  }
  throw Error('Limite de páginas atingido');
}
export async function ownedLists(signal: AbortSignal): Promise<List[]> {
  const account = accountId();
  const found = new Map<string, List>();
  for await (const page of pages('ListsManagementPageTimeline', { count: 100 }, signal)) {
    const timeline = obj(obj(obj(obj(page.data).viewer).list_management_timeline).timeline);
    if (!Array.isArray(timeline.instructions)) throw Error('Formato de listas não reconhecido');
    for (const node of objects(timeline.instructions)) {
      const id = node.rest_id ?? node.id_str;
      const owner =
        node.user_id_str ??
        obj(node.user).id_str ??
        obj(node.user).rest_id ??
        obj(obj(obj(node.user_results).result).legacy).id_str ??
        obj(obj(node.user_results).result).rest_id;
      if (
        owner === account &&
        typeof id === 'string' &&
        /^\d+$/.test(id) &&
        typeof node.name === 'string'
      )
        found.set(id, { id, name: node.name });
    }
  }
  debug('graphql', found.size ? 'ok' : 'miss', 'parse results', String(found.size));
  return [...found.values()];
}
export async function fetchMembers(listId: string, signal: AbortSignal): Promise<Member[]> {
  if (!/^\d+$/.test(listId)) throw Error('Lista inválida');
  const found = new Map<string, Member>();
  for await (const page of pages('ListMembers', { listId, count: 100 }, signal)) {
    for (const node of objects(page)) {
      if (node.__typename !== 'User') continue;
      const core = obj(node.core),
        legacy = obj(node.legacy),
        handle = core.screen_name ?? legacy.screen_name,
        id = node.rest_id;
      if (
        typeof handle === 'string' &&
        /^[a-zA-Z0-9_]{1,15}$/.test(handle) &&
        typeof id === 'string' &&
        /^\d+$/.test(id)
      )
        found.set(id, {
          listId,
          handle,
          name: String(core.name ?? legacy.name ?? handle),
          userId: id,
          avatar:
            typeof obj(node.avatar).image_url === 'string'
              ? String(obj(node.avatar).image_url)
              : typeof legacy.profile_image_url_https === 'string'
                ? legacy.profile_image_url_https
                : undefined,
        });
    }
  }
  return [...found.values()];
}
export async function addMember(listId: string, userId: string, signal: AbortSignal) {
  if (!/^\d+$/.test(listId) || !/^\d+$/.test(userId)) throw Error('ID inválido');
  const result = await request('ListAddMember', { listId, userId }, signal, true);
  const list = obj(obj(result.data).list);
  if ((list.rest_id ?? list.id_str) !== listId)
    throw Error('Inclusão não confirmada; verifique antes de repetir');
}

export async function resolveUser(handle: string, signal: AbortSignal) {
  if (!/^[a-zA-Z0-9_]{1,15}$/.test(handle)) throw Error('Usuário inválido');
  const raw = await request(
    'UserByScreenName',
    { screen_name: handle, withSafetyModeUserFields: true },
    signal,
  );
  const user = obj(obj(obj(raw.data).user).result);
  const name = obj(user.core).screen_name ?? obj(user.legacy).screen_name;
  if (
    typeof name !== 'string' ||
    name.toLowerCase() !== handle.toLowerCase() ||
    typeof user.rest_id !== 'string' ||
    !/^\d+$/.test(user.rest_id)
  )
    throw Error('Identidade não confirmada');
  return user.rest_id;
}

export async function relayLists(signal: AbortSignal, initialCursor?: string) {
  const account = accountId();
  const found = new Map<string, ReturnType<typeof parseRelayLists>['lists'][number]>();
  const seen = new Set<string>();
  let cursor = initialCursor;

  for (let i = 0; i < 40; i++) {
    signal.throwIfAborted();
    if (account !== accountId()) throw Error('Conta alterada');

    const raw = await request(
      'listsManagementQuery',
      {
        ...RELAY_LIST_VARIABLES,
        ...(cursor ? { cursor } : {}),
      },
      signal,
    );

    const page = parseRelayLists(raw, account);
    for (const list of page.lists) found.set(list.id, list);

    if (page.terminated || !page.cursor) return [...found.values()];
    if (seen.has(page.cursor)) throw Error('Cursor Relay repetido');
    seen.add(page.cursor);
    cursor = page.cursor;
  }
  throw Error('Limite de páginas Relay atingido');
}
