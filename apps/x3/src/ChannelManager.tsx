import { useEffect, useState } from "react";
import { identity, switchChannel } from "./channel";
import { type CatalogChannel, type ChannelCatalog } from "./channel-catalog";
import { cachedCatalog, fetchCatalog } from "./channel-catalog-client";
import { observedChannel } from "./channel-presence";
import { isNewerVersion } from "./update-metadata";

declare const __X3_VERSION__: string;

function ChannelCard({ channel }: { channel: CatalogChannel }) {
  const active = channel.branch === identity.branch;

  const observed = observedChannel(channel.id, channel.branch);

  const localVersion = active ? __X3_VERSION__ : observed?.version;

  const outdated = localVersion
    ? isNewerVersion(channel.version, localVersion)
    : false;

  return (
    <article className="x3-channel-card">
      <div className="x3-channel-card-header">
        <span className="x3-channel-symbol" aria-hidden="true">
          {channel.stable ? "✓" : "⌘"}
        </span>

        <div className="x3-channel-description">
          <strong>{channel.stable ? "Stable" : channel.branch}</strong>

          <small>
            {channel.stable ? "main" : "Experimental"}
            {" · v"}
            {channel.version}
          </small>
        </div>

        {active && <span className="x3-channel-active">Ativo</span>}
      </div>

      <div className="x3-channel-details">
        {active
          ? `Em execução: v${localVersion}`
          : observed
            ? `Última execução: v${observed.version}`
            : "Instalação não confirmada"}

        {outdated && (
          <span className="x3-channel-update">Atualização disponível</span>
        )}
      </div>

      <div className="x3-channel-actions">
        {!active && (
          <button
            type="button"
            className="native-action"
            onClick={() => switchChannel(channel.branch)}
          >
            Abrir nesta aba
          </button>
        )}

        {(!active || outdated) && (
          <a
            className="native-action"
            href={channel.downloadUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            {outdated ? "Atualizar" : observed ? "Reinstalar" : "Instalar"}
          </a>
        )}
      </div>
    </article>
  );
}

export function ChannelManager() {
  const [catalog, setCatalog] = useState<ChannelCatalog | undefined>(
    cachedCatalog,
  );

  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    void fetchCatalog().then(
      (result) => {
        if (active) {
          setCatalog(result);
          setFailed(false);
        }
      },
      () => {
        if (active) setFailed(true);
      },
    );

    return () => {
      active = false;
    };
  }, []);

  async function refresh() {
    setLoading(true);
    setFailed(false);

    try {
      setCatalog(await fetchCatalog());
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }

  const current: CatalogChannel = {
    ...identity,
    version: __X3_VERSION__,
    publishedAt: "",
  };

  const channels = catalog?.channels ?? [];

  const visible = channels.some((channel) => channel.id === identity.id)
    ? channels
    : [current, ...channels];

  return (
    <section className="x3-channel-manager" aria-label="Canais do X3">
      <header className="x3-channel-heading">
        <div>
          <strong>Canais do X3</strong>
          <small>Distribuições independentes por aba</small>
        </div>

        <button
          type="button"
          className="native-action"
          disabled={loading}
          onClick={() => void refresh()}
          aria-label="Atualizar catálogo de canais"
        >
          {loading ? "Verificando…" : "Atualizar"}
        </button>
      </header>

      {catalog && (
        <small className="x3-channel-global">
          Versão global: v{catalog.globalVersion}
        </small>
      )}

      {failed && (
        <p role="status" className="x3-channel-notice">
          {catalog
            ? "Catálogo offline. Exibindo a última consulta."
            : "Catálogo ainda indisponível."}
        </p>
      )}

      <div className="x3-channel-grid">
        {visible.map((channel) => (
          <ChannelCard key={channel.id} channel={channel} />
        ))}
      </div>

      {!identity.stable && (
        <button
          type="button"
          className="native-action"
          onClick={() => switchChannel("main")}
        >
          Voltar para Stable
        </button>
      )}

      <small className="x3-channel-footnote">
        Cada canal mantém seus próprios dados e atualizações. A instalação é
        confirmada pelo gerenciador de userscripts. A troca afeta somente esta
        aba.
      </small>
    </section>
  );
}
