import { responseShape, inspectResponse } from './network-shape';
import { restoreNetwork, persistNetwork } from './network-storage';
import { accountId } from './list-cache';
// Passive metadata-only observer. Never retain credentials or raw payloads.
declare const unsafeWindow: Window & typeof globalThis;
type Entry = {
  id: number;
  operation: string;
  queryId: string;
  endpoint: string;
  method: string;
  transport: string;
  at: number;
  status?: number;
  ms?: number;
  error?: string;
  variables?: Record<string, string>;
  features?: Record<string, boolean>;
  responseShape?: Record<string, string>;
  parameterKeys?: string[];
};
const rows: Entry[] = [];
let seq = 0;
let dropped = 0;
let installed = false;
let paused = false;
let mode = 'not installed';
let account = '';
let storageStatus = 'initializing';
let generation = 0;
let observedResources = 0;
let hookFetch = 0;
let hookXHR = 0;
let resourceObserver = 'not installed';
const seenResources = new Set<string>();
function scanResources() {
  if (paused) return;
  for (const item of performance.getEntriesByType('resource')) {
    const e = item as PerformanceResourceTiming;
    const key = e.name + '|' + e.startTime;
    if (seenResources.has(key)) continue;
    seenResources.add(key);
    observedResources++;
    if (seenResources.size > 4000) seenResources.delete(seenResources.values().next().value!);
    if (!e.name.includes('/graphql/') && !['fetch', 'xmlhttprequest'].includes(e.initiatorType))
      continue;
    const row = begin(e.name, 'UNKNOWN', 'performance');
    if (row) {
      row.ms = Math.round(e.duration);
      const status = (e as PerformanceResourceTiming & { responseStatus?: number }).responseStatus;
      if (status) row.status = status;
    }
  }
}

function checkAccount() {
  const current = accountId();
  if (current === account) return;
  account = current;
  rows.length = 0;
  dropped = 0;
  const epoch = ++generation;
  if (!current) return;
  void restoreNetwork<Entry[]>([])
    .then((old) => {
      if (epoch !== generation || accountId() !== current) return;
      const recent = old.filter((e) => Date.now() - e.at < 86400000).slice(-500);
      rows.unshift(...recent.map((e) => ({ ...e, id: ++seq })));
      if (rows.length > 500) rows.splice(0, rows.length - 500);
      storageStatus = 'ready';
    })
    .catch(() => {
      storageStatus = 'unavailable';
    });
}
function flush() {
  checkAccount();
  if (account)
    void persistNetwork(rows.slice(-500)).catch(() => {
      storageStatus = 'write failed';
    });
}
export function networkReport() {
  checkAccount();
  return {
    schema: 3,
    mode,
    storageStatus,
    paused,
    dropped,
    observedResources,
    hookFetch,
    hookXHR,
    resourceObserver,
    entries: rows.map((x) => ({ ...x })),
  };
}
export function clearNetwork() {
  rows.length = 0;
  dropped = 0;
  generation++;
  flush();
}
export function pauseNetwork(value: boolean) {
  paused = value;
}
function shape(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => /^[a-zA-Z_][a-zA-Z0-9_]{0,79}$/.test(k))
      .slice(0, 100)
      .map(([k, v]) => [k, Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v]),
  );
}
function flags(value: unknown) {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k, v]) => /^[a-zA-Z_][a-zA-Z0-9_]{0,100}$/.test(k) && typeof v === 'boolean')
      .slice(0, 200),
  ) as Record<string, boolean>;
}
function parse(value: string | null) {
  try {
    return JSON.parse(value || '{}');
  } catch {
    return {};
  }
}
function begin(raw: string, method: string, transport: string, body?: unknown) {
  checkAccount();
  if (paused) return;
  try {
    const u = new URL(raw, location.href);
    if (!['x.com', 'api.x.com', 'twitter.com', 'api.twitter.com'].includes(u.hostname)) return;
    const m = u.pathname.match(/\/graphql\/([\w-]+)\/([\w]+)\/?$/);
    if (!m && !/\/(?:i\/api|api|1\.1|2)\//.test(u.pathname)) return;
    const data = typeof body === 'string' && body.length < 100000 ? parse(body) : {};
    const row: Entry = {
      id: ++seq,
      operation: m?.[2] ?? 'REST',
      queryId: m?.[1] ?? '',
      endpoint: u.origin + (m ? u.pathname : '/[REST endpoint redacted]'),
      parameterKeys: [...u.searchParams.keys()].filter(
        (k) =>
          /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k) &&
          !/(token|secret|password|cookie|authorization)/i.test(k),
      ),
      method,
      transport,
      at: Date.now(),
      variables: shape(data?.variables ?? parse(u.searchParams.get('variables'))),
      features: flags(data?.features ?? parse(u.searchParams.get('features'))),
    };
    rows.push(row);
    if (rows.length > 500) {
      rows.shift();
      dropped++;
    }
    return row;
  } catch {
    return;
  }
}
function finish(row: Entry | undefined, status: number, error?: string) {
  if (row) {
    row.status = status;
    row.ms = Date.now() - row.at;
    row.error = error;
  }
}
export function installNetwork() {
  if (installed) return;
  installed = true;
  try {
    scanResources();
    const observer = new PerformanceObserver(scanResources);
    observer.observe({ type: 'resource', buffered: true });
    resourceObserver = 'active';
  } catch {
    resourceObserver = 'polling';
  }
  window.setInterval(scanResources, 2000);
  checkAccount();
  window.setInterval(flush, 3000);
  window.addEventListener('pagehide', flush);
  try {
    const page = typeof unsafeWindow === 'undefined' ? window : unsafeWindow;
    mode = page === window ? 'window' : 'unsafeWindow';
    const original = page.fetch;
    page.fetch = function (this: Window, input, init) {
      hookFetch++;
      const req = typeof input === 'object' && 'url' in input ? input : undefined;
      const row = begin(
        req?.url ?? String(input),
        init?.method ?? req?.method ?? 'GET',
        'fetch',
        init?.body,
      );
      try {
        const result = original.call(this, input, init);
        void result.then(
          (res) => {
            finish(row, res.status);
            if (row)
              void inspectResponse(res)
                .then((s) => {
                  if (s) row.responseShape = s;
                })
                .catch(() => {});
          },
          () => finish(row, 0, 'network rejection'),
        );
        return result;
      } catch (e) {
        finish(row, 0, 'synchronous failure');
        throw e;
      }
    };
    const proto = page.XMLHttpRequest.prototype;
    const open = proto.open;
    const send = proto.send;
    const pending = new WeakMap<XMLHttpRequest, { url: string; method: string }>();
    proto.open = function (
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ) {
      pending.set(this, { url: String(url), method });
      return Reflect.apply(open, this, [method, url, ...rest]);
    } as typeof open;
    proto.send = function (this: XMLHttpRequest, body) {
      hookXHR++;
      const p = pending.get(this);
      const row = p ? begin(p.url, p.method, 'xhr', body) : undefined;
      if (row)
        this.addEventListener(
          'loadend',
          () => {
            finish(row, this.status, this.status === 0 ? 'network failure or abort' : undefined);
            try {
              if (row && this.responseType === 'json')
                row.responseShape = responseShape(this.response);
              else if (
                row &&
                (!this.responseType || this.responseType === 'text') &&
                this.responseText.length < 262144 &&
                /json/i.test(this.getResponseHeader('content-type') ?? '')
              )
                row.responseShape = responseShape(JSON.parse(this.responseText));
            } catch {}
          },
          { once: true },
        );
      try {
        return send.call(this, body);
      } catch (e) {
        finish(row, 0, 'synchronous failure');
        throw e;
      }
    };
  } catch {
    mode += ' / installation failed';
  }
}
