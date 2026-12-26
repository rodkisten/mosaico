import {
  validateTheme,
  type Consumer,
  type ThemeDocument,
  type ThemeMode,
} from "@rodkisten/uai-tokens/contract";
import { ThemeLoader } from "@rodkisten/uai-tokens/loader";
import { createConsumerTheme } from "@rodkisten/uai-tokens/presets";
import { mountTheme, type ThemeHandle } from "@rodkisten/uai-tokens/runtime";

type Options = {
  consumer: Consumer;
  target: HTMLElement;
  mode: () => ThemeMode;
};

function readCache(key: string, consumer: Consumer) {
  try {
    const raw = localStorage.getItem(key);

    if (!raw || raw.length > 65536) return undefined;

    const theme = validateTheme(JSON.parse(raw));

    return theme.consumer === consumer ? theme : undefined;
  } catch {
    return undefined;
  }
}

function writeCache(key: string, theme: ThemeDocument) {
  try {
    localStorage.setItem(key, JSON.stringify(theme));
  } catch {
    // Storage is optional.
  }
}

function createThemeOwner(options: Options) {
  const { consumer, target, mode } = options;
  const key = `uai:verified-theme:v1:${consumer}`;

  let published = readCache(key, consumer);
  let preview: ThemeDocument | undefined;
  let handle: ThemeHandle | undefined;
  let disposed = false;

  function render() {
    if (disposed) return;

    const selected = preview ?? published;

    if (!selected) {
      handle?.dispose();
      handle = undefined;

      delete target.dataset.uaiVersion;
      delete target.dataset.uaiPreview;
      return;
    }

    if (handle) {
      handle.update(selected, mode());
    } else {
      handle = mountTheme(target, selected, mode());
    }

    target.dataset.uaiVersion = selected.version;

    if (preview) {
      target.dataset.uaiPreview = "true";
    } else {
      delete target.dataset.uaiPreview;
    }
  }

  function acceptPublished(theme: ThemeDocument) {
    if (disposed) return;

    published = theme;
    writeCache(key, theme);

    if (!preview) render();
  }

  function acceptPreview(theme: ThemeDocument) {
    if (disposed || theme.consumer !== consumer) return;

    preview = theme;
    render();
  }

  function clearPreview() {
    if (!preview) return;

    preview = undefined;
    render();
  }

  function dispose() {
    if (disposed) return;

    disposed = true;
    handle?.dispose();
    handle = undefined;

    delete target.dataset.uaiVersion;
    delete target.dataset.uaiPreview;
  }

  render();

  return {
    render,
    acceptPublished,
    acceptPreview,
    clearPreview,
    dispose,
  };
}

function startPublishedRefresh(
  options: Options,
  accept: (theme: ThemeDocument) => void,
  syncMode: () => void,
) {
  const loader = new ThemeLoader({
    consumer: options.consumer,
    baseUrl: "https://themes.migos.club",
    fallback: createConsumerTheme(options.consumer),
  });

  let disposed = false;
  let pending = false;

  async function refresh() {
    if (disposed || pending) return;

    pending = true;

    try {
      const result = await loader.load();

      if (!disposed && result.source === "remote") {
        accept(result.theme);
      }
    } finally {
      pending = false;
    }
  }

  function refreshVisible() {
    if (document.visibilityState !== "visible") return;

    syncMode();
    void refresh();
  }

  const timer = window.setInterval(refreshVisible, 60000);

  window.addEventListener("focus", refreshVisible);

  document.addEventListener("visibilitychange", refreshVisible);

  void refresh();

  return () => {
    disposed = true;

    window.clearInterval(timer);
    window.removeEventListener("focus", refreshVisible);

    document.removeEventListener("visibilitychange", refreshVisible);
  };
}

function connectPreview(
  consumer: Consumer,
  accept: (theme: ThemeDocument) => void,
  restore: () => void,
) {
  const origin = "https://uai.migos.club";
  const source = window.opener;

  const nonce = new URL(location.href).searchParams.get("uai-preview");

  if (!source || !nonce || !/^[a-f0-9-]{36}$/.test(nonce)) {
    return () => {};
  }

  let closed = false;

  function receive(event: MessageEvent) {
    if (
      closed ||
      event.origin !== origin ||
      event.source !== source ||
      event.data?.nonce !== nonce
    ) {
      return;
    }

    if (event.data?.type === "uai:preview:end") {
      close();
      return;
    }

    if (
      event.data?.type !== "uai:preview:theme" ||
      typeof event.data.theme !== "string" ||
      event.data.theme.length > 65536
    ) {
      return;
    }

    try {
      const theme = validateTheme(JSON.parse(event.data.theme));

      if (theme.consumer === consumer) {
        accept(theme);
      }
    } catch {
      // Reject malformed messages.
    }
  }

  function announce() {
    if (source.closed) {
      close();
      return;
    }

    source.postMessage({ type: "uai:preview:ready", nonce }, origin);
  }

  function close() {
    if (closed) return;

    closed = true;

    window.clearInterval(heartbeat);
    window.clearTimeout(expiry);
    window.removeEventListener("message", receive);
    window.removeEventListener("pagehide", close);

    restore();
  }

  const heartbeat = window.setInterval(announce, 2000);
  const expiry = window.setTimeout(close, 15 * 60 * 1000);

  window.addEventListener("message", receive);
  window.addEventListener("pagehide", close);

  announce();

  return close;
}

export function installConsumerTheme(options: Options) {
  const owner = createThemeOwner(options);

  const stopRefresh = startPublishedRefresh(
    options,
    owner.acceptPublished,
    owner.render,
  );

  const stopPreview = connectPreview(
    options.consumer,
    owner.acceptPreview,
    owner.clearPreview,
  );

  return {
    syncMode: owner.render,
    dispose() {
      stopRefresh();
      stopPreview();
      owner.dispose();
    },
  };
}
