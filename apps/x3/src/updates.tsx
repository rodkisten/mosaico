import { isNewerVersion, parseUpdateMetadata } from "./update-metadata";
export { isNewerVersion } from "./update-metadata";
import { identity } from "./channel";
import { useCallback, useEffect, useRef, useState } from "react";

declare const __X3_VERSION__: string;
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

const downloadUrl = identity.downloadUrl;
const metadataUrl = identity.updateUrl;
const interval = 15 * 60 * 1000;

export function useUpdateStatus() {
  const installed =
    typeof GM_info === "undefined" ? __X3_VERSION__ : GM_info.script.version;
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
          const metadata = parseUpdateMetadata(
            responseText,
            identity.namespace,
          );

          if (status !== 200 || !metadata) {
            setLatest(undefined);
            return finish(true);
          }

          const { version } = metadata;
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
    <div className="x3-card">
      <strong>
        {status.latest ? "Atualização disponível" : "Versão do X3"}
      </strong>
      <small>
        {status.installed ? "v" + status.installed : "Versão indisponível"}
        {status.latest && " → v" + status.latest}
      </small>
      {status.latest && (
        <a
          className="native-action x3-button-primary"
          href={downloadUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Instalar v{status.latest}
        </a>
      )}
      <button type="button" disabled={status.checking} onClick={status.check}>
        {status.checking ? "Verificando…" : "Verificar atualizações"}
      </button>
      {status.failed && (
        <small>Não foi possível verificar. Tente novamente.</small>
      )}
    </div>
  );
}
