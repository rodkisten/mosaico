import { subscribeSocialActions } from './social-events';
import { useEffect, useState } from 'react';
import { FeatureToggle } from './ListPanel';
import { accountId } from './list-cache';

declare function GM_getValue(key: string, fallback: string): string | Promise<string>;
declare function GM_setValue(key: string, value: string): void | Promise<void>;
declare function GM_xmlhttpRequest(options: {
  method: string;
  url: string;
  headers: Record<string, string>;
  data?: string;
  anonymous: boolean;
  redirect: 'error';
  timeout: number;
  onload: (response: { status: number; responseText: string; finalUrl?: string }) => void;
  onerror: () => void;
  ontimeout: () => void;
}): unknown;

type Action = 'retweet' | 'bookmark' | 'like';
type Config = {
  enabled: boolean;
  url: string;
  token: string;
  channel: string;
  retweet: boolean;
  bookmark: boolean;
  like: boolean;
};
const defaults: Config = {
  enabled: false,
  url: 'https://telegram.migos.club',
  token: '',
  channel: '',
  retweet: false,
  bookmark: false,
  like: false,
};
const pending = new Set<string>();
const status = new Map<string, string>();
async function load(account: string): Promise<Config> {
  if (!/^\d+$/.test(account)) return defaults;
  const saved = JSON.parse(await GM_getValue('relay:config:' + account, '{}'));
  return { ...defaults, ...saved, url: saved.url || defaults.url };
}
function endpoint(config: Config, path: string) {
  const url = new URL(config.url);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  )
    throw Error('Informe a origem HTTPS do Relay');
  return url.origin + path;
}
function request(config: Config, path: string, body?: unknown): Promise<unknown> {
  const url = endpoint(config, path);
  if (!config.token.trim()) throw Error('Token necessário');
  return new Promise((resolve, reject) =>
    GM_xmlhttpRequest({
      method: body ? 'POST' : 'GET',
      url,
      anonymous: true,
      redirect: 'error',
      timeout: 60000,
      headers: {
        Authorization: 'Bearer ' + config.token.trim(),
        'Content-Type': 'application/json',
      },
      data: body ? JSON.stringify(body) : undefined,
      onload: (res) => {
        try {
          if (res.finalUrl && res.finalUrl !== url) throw Error('Redirecionamento inesperado');
          if (res.status < 200 || res.status >= 300) throw Error('HTTP ' + res.status);
          const value = JSON.parse(res.responseText);
          if (value.ok === false) throw Error('Relay recusou a operação');
          resolve(value);
        } catch (error) {
          reject(error);
        }
      },
      onerror: () => reject(Error('Falha de conexão')),
      ontimeout: () => reject(Error('Tempo limite')),
    }),
  );
}
export function installRelayMedia() {
  return subscribeSocialActions((event) => {
    if (!('tweetId' in event) || !['retweet', 'bookmark', 'like'].includes(event.action)) return;
    const account = accountId();
    if (!/^\d+$/.test(account) || !/^\d+$/.test(event.tweetId)) return;
    deliver({ action: event.action as Action, id: event.tweetId, account, url: event.url });
  });
}

function deliver(event: { action: Action; id: string; account: string; url: string }) {
  const key = event.account + ':' + event.id + ':' + event.action;
  if (pending.has(key)) return;
  pending.add(key);
  void (async () => {
    const config = await load(event.account);
    if (!config.enabled || !config[event.action] || event.account !== accountId()) return;
    status.set(event.account, 'Enviando mídia…');
    await request(config, '/resolve-and-send', {
      url: event.url,
      force: false,
      includeThumbnail: false,
      ...(config.channel.trim() ? { channel: config.channel.trim() } : {}),
      metadata: { source: 'x3', action: event.action },
    });
    status.set(event.account, 'Último envio confirmado');
  })()
    .catch((error) => status.set(event.account, 'Falha: ' + String(error)))
    .finally(() => pending.delete(key));
}
export function RelayPanel() {
  const [account, setAccount] = useState(accountId);
  const [config, setConfig] = useState(defaults);
  const [message, setMessage] = useState('');
  const [delivery, setDelivery] = useState('');
  const [connection, setConnection] = useState('Não verificada');
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setAccount(accountId());
      setDelivery(status.get(account) ?? '');
    }, 1000);
    return () => window.clearInterval(timer);
  }, [account]);

  useEffect(() => {
    let active = true;
    setReady(false);
    setConfig(defaults);
    setMessage('');
    setDelivery('');
    setChannels([]);
    setConnection('Não verificada');
    void load(account)
      .then((value) => {
        if (!active) return;
        setConfig(value);
        setReady(/^\d+$/.test(account));
      })
      .catch(() => {
        if (active) setMessage('Falha ao carregar configurações');
      });
    return () => {
      active = false;
    };
  }, [account]);

  const change = <K extends keyof Config>(key: K, value: Config[K]) => {
    setConfig((old) => ({ ...old, [key]: value }));
    if (key === 'url' || key === 'token') {
      setConnection('Não verificada');
      setChannels([]);
    }
  };
  const run = async (save: boolean) => {
    if (busy || !ready) return;
    setBusy(true);
    setMessage('');
    try {
      if (account !== accountId()) throw Error('Conta alterada');
      if (!save || config.enabled) {
        const response = await request(config, '/channels');
        if (account !== accountId()) throw Error('Conta alterada');
        const value = response as { channels?: unknown; data?: unknown };
        const rows = Array.isArray(response)
          ? response
          : Array.isArray(value.channels)
            ? value.channels
            : Array.isArray(value.data)
              ? value.data
              : [];
        setChannels(
          rows.flatMap((row) => {
            if (typeof row === 'string') return [{ id: row, name: row }];
            if (!row || typeof row !== 'object') return [];
            const id = row.id ?? row.channel ?? row.chat_id ?? row.key;
            if (typeof id !== 'string' && typeof id !== 'number') return [];
            return [{ id: String(id), name: String(row.name ?? row.title ?? row.label ?? id) }];
          }),
        );
        setConnection('Conectado');
      }
      if (save) {
        await GM_setValue('relay:config:' + account, JSON.stringify(config));
        setMessage('Configurações salvas');
      }
    } catch (error) {
      setConnection('Falha na conexão');
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const field =
    'xthree:w-full xthree:rounded-xl xthree:border xthree:border-current/20 xthree:p-3 xthree:bg-transparent';
  const button = 'native-action xthree:min-h-11 xthree:font-semibold';

  return (
    <section className="xthree:flex xthree:flex-col xthree:gap-4">
      <div className="xthree:flex xthree:flex-col xthree:gap-2">
        <h3>Relay</h3>
        <small>Envie mídias ao Telegram automaticamente.</small>
        <p role="status" className="xthree:text-sm">
          {connection === 'Conectado' ? '●' : '○'} {connection}
        </p>
      </div>
      <FeatureToggle
        title="Ativar Relay"
        description="Enviar mídias de ações confirmadas"
        checked={config.enabled}
        onChange={(value) => change('enabled', value)}
      />
      <div className="xthree:flex xthree:flex-col xthree:gap-2">
        <h3>Conexão</h3>
        <input
          aria-label="URL do Relay"
          type="url"
          className={field}
          value={config.url}
          onChange={(e) => change('url', e.target.value)}
          placeholder={defaults.url}
        />
        <input
          aria-label="Token Relay"
          type="password"
          autoComplete="off"
          className={field}
          value={config.token}
          onChange={(e) => change('token', e.target.value)}
          placeholder="Credencial privada"
        />
        <button
          className={button}
          disabled={!ready || busy || !config.token.trim()}
          onClick={() => void run(false)}
        >
          {busy ? 'Aguarde…' : 'Verificar conexão'}
        </button>
        <small>Canal de destino</small>
        {channels.length ? (
          <select
            aria-label="Canal de destino"
            className={field}
            value={config.channel}
            onChange={(e) => change('channel', e.target.value)}
          >
            <option value="">Canal padrão</option>
            {config.channel && !channels.some((c) => c.id === config.channel) && (
              <option value={config.channel}>{config.channel}</option>
            )}
            {channels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        ) : (
          <input
            aria-label="Canal de destino"
            className={field}
            value={config.channel}
            onChange={(e) => change('channel', e.target.value)}
            placeholder="Canal padrão"
          />
        )}
      </div>
      <h3>Enviar mídia ao</h3>
      <FeatureToggle
        title="Curtir"
        description="Likes confirmados"
        checked={config.like}
        onChange={(value) => change('like', value)}
      />
      <FeatureToggle
        title="Repostar"
        description="Retweets confirmados"
        checked={config.retweet}
        onChange={(value) => change('retweet', value)}
      />
      <FeatureToggle
        title="Salvar"
        description="Bookmarks confirmados"
        checked={config.bookmark}
        onChange={(value) => change('bookmark', value)}
      />
      <button className={button} disabled={!ready || busy} onClick={() => void run(true)}>
        Salvar configurações
      </button>
      {message && <small role="status">{message}</small>}
      <div className="xthree:rounded-xl xthree:border xthree:border-current/15 xthree:p-3">
        <strong>Atividade</strong>
        <p role="status">{delivery || 'Nenhum envio nesta sessão'}</p>
      </div>
    </section>
  );
}
