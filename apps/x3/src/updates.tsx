import { useCallback, useEffect, useRef, useState } from "react";

declare const __X3_DOWNLOAD_URL__: string;
declare const GM_info: { script: { version: string } };
declare const GM_xmlhttpRequest: (options: {
  method: "GET";
  url: string;
  timeout: number;
  anonymous: boolean;
  onload: (response: { status: number; responseText: string }) => void;
  onerror: () => void;
  ontimeout: () => void;
}) => void;

const downloadUrl = __X3_DOWNLOAD_URL__;
const metadataUrl = downloadUrl.replace(/\.user\.js$/, ".meta.js");
const interval = 15 * 60 * 1000;

export function isNewerVersion(remote: string, installed: string): boolean {
  if (![remote, installed].every((v) => /^\d+\.\d+\.\d+$/.test(v)))
    return false;
  const a = remote.split(".").map(Number);
  const b = installed.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

export function useUpdateStatus() {
  const installed =
    typeof GM_info === "undefined" ? "" : GM_info.script.version;
  const [latest, setLatest] = useState<string>();
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef(false);
  const check = useCallback(() => {
    if (!installed || typeof GM_xmlhttpRequest !== "function" || active.current)
      return;
    active.current = true;
    setChecking(true);
    setFailed(false);
    const finish = (error: boolean) => {
      active.current = false;
      setChecking(false);
      setFailed(error);
    };
    try {
      GM_xmlhttpRequest({
        method: "GET",
        url: metadataUrl + "?t=" + Date.now(),
        timeout: 10000,
        anonymous: true,
        onload: ({ status, responseText }) => {
          const version = responseText.match(
            /^\/\/\s*@version\s+(\d+\.\d+\.\d+)\s*$/m,
          )?.[1];
          if (status !== 200 || !version) return finish(true);
          setLatest(isNewerVersion(version, installed) ? version : undefined);
          finish(false);
        },
        onerror: () => finish(true),
        ontimeout: () => finish(true),
      });
    } catch {
      finish(true);
    }
  }, [installed]);
  useEffect(() => {
    check();
    const timer = window.setInterval(check, interval);
    return () => window.clearInterval(timer);
  }, [check]);
  return { installed, latest, checking, failed, check };
}

export function UpdatePanel({
  status,
}: {
  status: ReturnType<typeof useUpdateStatus>;
}) {
  return (
    <div
      style={{
        border: "1px solid #71767b55",
        borderRadius: 16,
        padding: 12,
        margin: "12px 0",
      }}
    >
      <strong>
        {status.latest ? "Atualização disponível" : "Versão do X3"}
      </strong>
      <small>
        {status.installed ? "v" + status.installed : "Versão indisponível"}
        {status.latest && " → v" + status.latest}
      </small>
      {status.latest && (
        <a
          className="native-action"
          style={{ display: "inline-block", marginTop: 10, color: "#1d9bf0" }}
          href={downloadUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Instalar v{status.latest}
        </a>
      )}
      <button
        type="button"
        disabled={status.checking}
        onClick={status.check}
        style={{ display: "block", marginTop: 8 }}
      >
        {status.checking ? "Verificando…" : "Verificar atualizações"}
      </button>
      {status.failed && (
        <small>Não foi possível verificar. Tente novamente.</small>
      )}
    </div>
  );
}
