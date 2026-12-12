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
let hookWorker = 0;
let bypassedSW = 0;
let resourceObserver = 'not installed';

const seenResources = new Set<string>();
const pendingByBridgeId = new Map<string, Entry>();
const recentNetworkTimestamps = new Map<string, number>();

const BRIDGE_EVENT = '__x_net_obs_' + Math.random().toString(36).slice(2);

function markNetworkCaptured(url: string) {
  recentNetworkTimestamps.set(url, Date.now());
  if (recentNetworkTimestamps.size > 1000) {
    const firstKey = recentNetworkTimestamps.keys().next().value;
    if (firstKey) recentNetworkTimestamps.delete(firstKey);
  }
}

function wasRecentlyCaptured(url: string): boolean {
  const ts = recentNetworkTimestamps.get(url);
  return ts !== undefined && Date.now() - ts < 5000;
}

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

    if (wasRecentlyCaptured(e.name)) continue;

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
  const previousAccount = account;
  account = current;

  if (previousAccount !== '') {
    rows.length = 0;
    dropped = 0;
  }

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
    hookWorker,
    bypassedSW,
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
      .filter(([k]) => /^[a-zA-Z0-9_.-]{1,120}$/.test(k))
      .slice(0, 150)
      .map(([k, v]) => [k, Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v]),
  );
}

function flags(value: unknown) {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k, v]) => /^[a-zA-Z0-9_.-]{1,120}$/.test(k) && typeof v === 'boolean')
      .slice(0, 250),
  ) as Record<string, boolean>;
}

function parse(value: unknown): Record<string, unknown> {
  if (!value) return {};
  if (typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      if (value.includes('=')) {
        try {
          const params = new URLSearchParams(value);
          const out: Record<string, unknown> = {};
          params.forEach((v, k) => {
            if (k === 'variables' || k === 'features') {
              out[k] = parse(v);
            } else {
              out[k] = v;
            }
          });
          return out;
        } catch {
          return {};
        }
      }
      return {};
    }
  }
  return {};
}

function extractBodyText(body: unknown): string | undefined {
  if (!body) return undefined;
  if (typeof body === 'string') return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    try {
      return new TextDecoder().decode(body);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function deriveRestOperationName(pathname: string): string {
  // Extrai o nome legível do endpoint REST (ex: /i/api/1.1/jot/client_event.json -> REST:jot/client_event.json)
  const clean = pathname
    .replace(/^\/(?:i\/api|api)\/(?:1\.1|2)\//, '')
    .replace(/^\/(?:i\/api|api|1\.1|2)\//, '')
    .replace(/^\//, '');
  return clean ? `REST:${clean}` : 'REST';
}

function begin(raw: string, method: string, transport: string, body?: unknown) {
  checkAccount();
  if (paused) return;
  try {
    const u = new URL(raw, location.href);
    if (!['x.com', 'api.x.com', 'twitter.com', 'api.twitter.com'].includes(u.hostname)) return;

    const m = u.pathname.match(/\/graphql\/([\w-]+)\/([\w]+)\/?$/);
    const isRest = /\/(?:i\/api|api|1\.1|2)\//.test(u.pathname);
    if (!m && !isRest) return;

    markNetworkCaptured(u.href);

    const rawBody = extractBodyText(body);
    const data = rawBody && rawBody.length < 500000 ? parse(rawBody) : {};

    const queryVars = parse(u.searchParams.get('variables'));
    const bodyVars = parse(data?.variables);
    // Se for REST e não tiver "variables", mostra o shape do próprio body/query params enviados
    const restFallbackVars =
      !m && Object.keys(queryVars).length === 0 && Object.keys(bodyVars).length === 0
        ? { ...Object.fromEntries(u.searchParams.entries()), ...data }
        : {};
    const mergedVars = { ...queryVars, ...bodyVars, ...restFallbackVars };

    const queryFeatures = parse(u.searchParams.get('features'));
    const bodyFeatures = parse(data?.features);
    const mergedFeatures = { ...queryFeatures, ...bodyFeatures };

    const row: Entry = {
      id: ++seq,
      operation: m?.[2] ?? deriveRestOperationName(u.pathname),
      queryId: m?.[1] ?? (typeof data?.queryId === 'string' ? data.queryId : ''),
      // Sem redacting: mantém o pathname completo e real da requisição REST ou GraphQL
      endpoint: u.origin + u.pathname,
      parameterKeys: [...u.searchParams.keys()],
      method: (method || 'GET').toUpperCase(),
      transport,
      at: Date.now(),
      variables: shape(mergedVars),
      features: flags(mergedFeatures),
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

function buildPageHookScript(eventName: string): string {
  return `
(function() {
  if (window.__X_NET_HOOKED__) return;
  window.__X_NET_HOOKED__ = true;

  var seq = 0;
  function emit(detail) {
    try {
      window.dispatchEvent(new CustomEvent(${JSON.stringify(eventName)}, { detail: detail }));
    } catch (e) {}
  }

  // 0. Força requisições fora do Service Worker (desregistra SWs ativos e neutraliza novos registros)
  try {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistrations().then(function(regs) {
        regs.forEach(function(reg) {
          reg.unregister().then(function(ok) {
            if (ok) emit({ type: 'sw_bypassed' });
          }).catch(function() {});
        });
      }).catch(function() {});

      if (navigator.serviceWorker.controller) {
        emit({ type: 'sw_bypassed' });
      }

      var origRegister = navigator.serviceWorker.register;
      navigator.serviceWorker.register = function() {
        emit({ type: 'sw_bypassed' });
        return Promise.reject(new DOMException('ServiceWorker disabled for network inspection', 'SecurityError'));
      };
    }
  } catch (e) {}

  function decodeBody(b) {
    if (!b) return Promise.resolve(undefined);
    if (typeof b === 'string') return Promise.resolve(b);
    if (b instanceof URLSearchParams) return Promise.resolve(b.toString());
    if (b instanceof ArrayBuffer || ArrayBuffer.isView(b)) {
      try { return Promise.resolve(new TextDecoder().decode(b)); } catch (e) { return Promise.resolve(undefined); }
    }
    if (typeof FormData !== 'undefined' && b instanceof FormData) {
      var obj = {};
      b.forEach(function(v, k) { if (typeof v === 'string') obj[k] = v; });
      return Promise.resolve(JSON.stringify(obj));
    }
    return Promise.resolve(undefined);
  }

  function installInScope(scope, transportPrefix) {
    if (!scope || scope.__X_SCOPE_HOOKED__) return;
    scope.__X_SCOPE_HOOKED__ = true;

    // 1. Hook fetch
    var origFetch = scope.fetch;
    if (typeof origFetch === 'function') {
      var hookedFetch = function(input, init) {
        var id = transportPrefix + '_f_' + (++seq);
        var url = '';
        var method = 'GET';
        var bodyPromise = Promise.resolve(undefined);

        try {
          if (typeof Request !== 'undefined' && input instanceof Request) {
            url = input.url;
            method = (init && init.method) || input.method || 'GET';
            if (init && init.body !== undefined) {
              bodyPromise = decodeBody(init.body);
            } else if (method !== 'GET' && method !== 'HEAD') {
              bodyPromise = input.clone().text().catch(function() { return undefined; });
            }
          } else {
            url = (input && typeof input === 'object' && 'url' in input) ? input.url : String(input);
            method = (init && init.method) || 'GET';
            if (init && init.body !== undefined) {
              bodyPromise = decodeBody(init.body);
            }
          }
        } catch (e) {}

        bodyPromise.then(function(bodyText) {
          emit({ type: 'begin', id: id, url: url, method: method, transport: transportPrefix + 'fetch', body: bodyText });
        });

        try {
          var p = origFetch.apply(this, arguments);
          p.then(function(res) {
            try {
              var ct = res.headers && res.headers.get('content-type');
              if (ct && /json/i.test(ct)) {
                res.clone().json().then(function(json) {
                  emit({ type: 'shape', id: id, response: json });
                }).catch(function() {});
              }
            } catch (e) {}
            emit({ type: 'finish', id: id, status: res.status });
          }, function() {
            emit({ type: 'finish', id: id, status: 0, error: 'network rejection' });
          });
          return p;
        } catch (err) {
          emit({ type: 'finish', id: id, status: 0, error: 'synchronous failure' });
          throw err;
        }
      };

      try {
        Object.defineProperty(scope, 'fetch', {
          value: hookedFetch,
          writable: true,
          configurable: true
        });
      } catch (e) {
        scope.fetch = hookedFetch;
      }
    }

    // 2. Hook XMLHttpRequest
    if (scope.XMLHttpRequest && scope.XMLHttpRequest.prototype) {
      var proto = scope.XMLHttpRequest.prototype;
      var origOpen = proto.open;
      var origSend = proto.send;
      var xhrMeta = new WeakMap();

      proto.open = function(method, url) {
        xhrMeta.set(this, { method: String(method || 'GET'), url: String(url || '') });
        return origOpen.apply(this, arguments);
      };

      proto.send = function(body) {
        var meta = xhrMeta.get(this);
        if (meta) {
          var id = transportPrefix + '_x_' + (++seq);
          var selfXhr = this;
          decodeBody(body).then(function(bodyText) {
            emit({ type: 'begin', id: id, url: meta.url, method: meta.method, transport: transportPrefix + 'xhr', body: bodyText });
          });

          this.addEventListener('loadend', function() {
            emit({
              type: 'finish',
              id: id,
              status: selfXhr.status,
              error: selfXhr.status === 0 ? 'network failure or abort' : undefined
            });
            try {
              if (selfXhr.responseType === 'json' && selfXhr.response) {
                emit({ type: 'shape', id: id, response: selfXhr.response });
              } else if ((!selfXhr.responseType || selfXhr.responseType === 'text') &&
                         selfXhr.responseText && selfXhr.responseText.length < 524288 &&
                         /json/i.test(selfXhr.getResponseHeader('content-type') || '')) {
                emit({ type: 'shape', id: id, response: JSON.parse(selfXhr.responseText) });
              }
            } catch (e) {}
          }, { once: true });
        }
        return origSend.apply(this, arguments);
      };
    }

    // 3. Hook navigator.sendBeacon
    if (scope.navigator && typeof scope.navigator.sendBeacon === 'function') {
      var origBeacon = scope.navigator.sendBeacon;
      scope.navigator.sendBeacon = function(url, data) {
        var id = transportPrefix + '_b_' + (++seq);
        decodeBody(data).then(function(bodyText) {
          emit({ type: 'begin', id: id, url: String(url), method: 'POST', transport: transportPrefix + 'beacon', body: bodyText });
          emit({ type: 'finish', id: id, status: 200 });
        });
        return origBeacon.apply(this, arguments);
      };
    }
  }

  installInScope(window, '');

  // 4. Patch universal de Worker e SharedWorker (suporta Classic E Module Workers)
  function buildWorkerPayloadCode() {
    return \`
      (function() {
        var seq = 0;
        function postToMain(detail) {
          try {
            if (typeof postMessage === 'function') {
              postMessage({ __X_WORKER_NET__: true, detail: detail });
            }
          } catch (e) {}
        }
        var origFetch = self.fetch;
        if (typeof origFetch === 'function') {
          self.fetch = function(input, init) {
            var id = 'w_f_' + (++seq) + '_' + Math.random().toString(36).slice(2, 6);
            var url = (typeof Request !== 'undefined' && input instanceof Request) ? input.url : (input && input.url ? input.url : String(input));
            var method = (init && init.method) || (input && input.method) || 'GET';
            var bodyPromise = Promise.resolve(undefined);
            if (init && init.body !== undefined) {
              if (typeof init.body === 'string') bodyPromise = Promise.resolve(init.body);
              else if (init.body instanceof URLSearchParams) bodyPromise = Promise.resolve(init.body.toString());
              else if (init.body instanceof ArrayBuffer || ArrayBuffer.isView(init.body)) {
                try { bodyPromise = Promise.resolve(new TextDecoder().decode(init.body)); } catch (e) {}
              }
            } else if (typeof Request !== 'undefined' && input instanceof Request && method !== 'GET') {
              bodyPromise = input.clone().text().catch(function() { return undefined; });
            }
            bodyPromise.then(function(b) {
              postToMain({ type: 'begin', id: id, url: url, method: method, transport: 'worker:fetch', body: b });
            });
            return origFetch.apply(this, arguments).then(function(res) {
              postToMain({ type: 'finish', id: id, status: res.status });
              try {
                var ct = res.headers && res.headers.get('content-type');
                if (ct && /json/i.test(ct)) {
                  res.clone().json().then(function(j) {
                    postToMain({ type: 'shape', id: id, response: j });
                  }).catch(function() {});
                }
              } catch (e) {}
              return res;
            }, function(err) {
              postToMain({ type: 'finish', id: id, status: 0, error: 'worker rejection' });
              throw err;
            });
          };
        }
        if (self.XMLHttpRequest && self.XMLHttpRequest.prototype) {
          var p = self.XMLHttpRequest.prototype;
          var oOpen = p.open;
          var oSend = p.send;
          var wm = new WeakMap();
          p.open = function(m, u) { wm.set(this, { method: String(m), url: String(u) }); return oOpen.apply(this, arguments); };
          p.send = function(b) {
            var meta = wm.get(this);
            if (meta) {
              var id = 'w_x_' + (++seq) + '_' + Math.random().toString(36).slice(2, 6);
              var bodyStr = typeof b === 'string' ? b : (b instanceof URLSearchParams ? b.toString() : undefined);
              postToMain({ type: 'begin', id: id, url: meta.url, method: meta.method, transport: 'worker:xhr', body: bodyStr });
              var xhr = this;
              this.addEventListener('loadend', function() {
                postToMain({ type: 'finish', id: id, status: xhr.status });
              }, { once: true });
            }
            return oSend.apply(this, arguments);
          };
        }
      })();
    \`;
  }

  function wrapWorkerScript(origUrl, isModule) {
    var resolved = new URL(origUrl, location.href).href;
    var loader = isModule
      ? 'import ' + JSON.stringify(resolved) + ';'
      : 'importScripts(' + JSON.stringify(resolved) + ');';
    var fullCode = buildWorkerPayloadCode() + '\\n' + loader;
    var blob = new Blob([fullCode], { type: 'application/javascript' });
    return URL.createObjectURL(blob);
  }

  if (typeof window.Worker === 'function') {
    var OrigWorker = window.Worker;
    window.Worker = function(scriptURL, options) {
      var isModule = !!(options && options.type === 'module');
      try {
        var wrappedUrl = wrapWorkerScript(scriptURL, isModule);
        var w = new OrigWorker(wrappedUrl, options);
        w.addEventListener('message', function(ev) {
          if (ev.data && ev.data.__X_WORKER_NET__) {
            emit(ev.data.detail);
          }
        });
        emit({ type: 'worker_spawn' });
        return w;
      } catch (e) {
        return new OrigWorker(scriptURL, options);
      }
    };
    window.Worker.prototype = OrigWorker.prototype;
  }

  if (typeof window.SharedWorker === 'function') {
    var OrigSharedWorker = window.SharedWorker;
    window.SharedWorker = function(scriptURL, options) {
      var isModule = !!(options && typeof options === 'object' && options.type === 'module');
      try {
        var wrappedUrl = wrapWorkerScript(scriptURL, isModule);
        var sw = new OrigSharedWorker(wrappedUrl, options);
        if (sw.port) {
          sw.port.addEventListener('message', function(ev) {
            if (ev.data && ev.data.__X_WORKER_NET__) {
              emit(ev.data.detail);
            }
          });
        }
        emit({ type: 'worker_spawn' });
        return sw;
      } catch (e) {
        return new OrigSharedWorker(scriptURL, options);
      }
    };
    window.SharedWorker.prototype = OrigSharedWorker.prototype;
  }
})();
`;
}

function injectPageScript(page: Window & typeof globalThis) {
  const scriptContent = buildPageHookScript(BRIDGE_EVENT);

  page.addEventListener(BRIDGE_EVENT, (ev: Event) => {
    const detail = (ev as CustomEvent).detail;
    if (!detail || typeof detail !== 'object') return;

    if (detail.type === 'worker_spawn') {
      hookWorker++;
      return;
    }

    if (detail.type === 'sw_bypassed') {
      bypassedSW++;
      return;
    }

    if (detail.type === 'begin') {
      if (detail.transport?.includes('fetch')) hookFetch++;
      else if (detail.transport?.includes('xhr')) hookXHR++;

      const row = begin(detail.url, detail.method, detail.transport, detail.body);
      if (row && detail.id) {
        pendingByBridgeId.set(detail.id, row);
        if (pendingByBridgeId.size > 1000) {
          const oldest = pendingByBridgeId.keys().next().value;
          if (oldest) pendingByBridgeId.delete(oldest);
        }
      }
      return;
    }

    if (detail.type === 'finish' && detail.id) {
      const row = pendingByBridgeId.get(detail.id);
      if (row) {
        finish(row, detail.status ?? 0, detail.error);
      }
      return;
    }

    if (detail.type === 'shape' && detail.id) {
      const row = pendingByBridgeId.get(detail.id);
      if (row && detail.response) {
        try {
          row.responseShape = responseShape(detail.response);
        } catch {}
        pendingByBridgeId.delete(detail.id);
      }
    }
  });

  try {
    const doc = page.document || document;
    const script = doc.createElement('script');
    script.textContent = scriptContent;
    (doc.head || doc.documentElement).appendChild(script);
    script.remove();
    return true;
  } catch {
    try {
      const doc = page.document || document;
      const blob = new Blob([scriptContent], { type: 'application/javascript' });
      const blobUrl = URL.createObjectURL(blob);
      const script = doc.createElement('script');
      script.src = blobUrl;
      script.onload = () => {
        URL.revokeObjectURL(blobUrl);
        script.remove();
      };
      (doc.head || doc.documentElement).appendChild(script);
      return true;
    } catch {
      return false;
    }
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
    const isSandbox = page !== window;
    mode = isSandbox ? 'unsafeWindow' : 'window';

    const injected = injectPageScript(page);
    if (injected) {
      mode += ' + page-inject + workers + sw-bypass';
    }

    if (!injected) {
      const original = page.fetch;
      page.fetch = function (this: Window, input, init) {
        hookFetch++;
        const req =
          typeof Request !== 'undefined' && input instanceof Request
            ? input
            : typeof input === 'object' && input !== null && 'url' in input
              ? (input as Request)
              : undefined;

        const url = req?.url ?? String(input);
        const method = init?.method ?? req?.method ?? 'GET';

        if (
          init?.body === undefined &&
          req &&
          typeof req.clone === 'function' &&
          method !== 'GET' &&
          method !== 'HEAD'
        ) {
          void req
            .clone()
            .text()
            .then((textBody) => {
              begin(url, method, 'fetch:req-clone', textBody);
            })
            .catch(() => {});
        }

        const row = begin(url, method, 'fetch', init?.body);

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
                  this.responseText.length < 524288 &&
                  /json/i.test(this.getResponseHeader('content-type') ?? '')
                )
                  row.responseShape = responseShape(JSON.parse(this.responseText));
              } catch {}
            },
            { once: true },
          );
        try {
          return send.call(this, body);
        } catch (error) {
          finish(row, 0, 'synchronous XHR failure');
          throw error;
        }
      };
    }
  } catch {
    mode += ' + hook-failed';
  }
}
