import { useEffect, useState } from 'react';
import { accountId } from './list-cache';

declare function GM_getValue(key: string, fallback: string): string | Promise<string>;
declare function GM_setValue(key: string, value: string): void | Promise<void>;
declare function GM_xmlhttpRequest(options: {
  method: string; url: string; headers: Record<string, string>; data?: string;
  anonymous: boolean; redirect: 'error'; timeout: number;
  onload: (response: { status: number; responseText: string; finalUrl?: string }) => void;
  onerror: () => void; ontimeout: () => void;
}): unknown;

type Action = 'retweet' | 'bookmark' | 'like';
type Config = { enabled: boolean; url: string; token: string; channel: string; retweet: boolean; bookmark: boolean; like: boolean };
type Event = { action: Action; id: string; account: string; field: string };
const defaults: Config = { enabled: false, url: '', token: '', channel: '', retweet: false, bookmark: false, like: false };
const operations: Record<string, [Action, string]> = {
  CreateRetweet: ['retweet', 'create_retweet'],
  CreateBookmark: ['bookmark', 'tweet_bookmark_put'],
  FavoriteTweet: ['like', 'favorite_tweet'],
};
const pending = new Set<string>();
const status = new Map<string, string>();
async function load(account: string): Promise<Config> {
  if (!/^\d+$/.test(account)) return defaults;
  return { ...defaults, ...JSON.parse(await GM_getValue('relay:config:' + account, '{}')) };
}
function endpoint(config: Config, path: string) {
  const url = new URL(config.url);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') throw Error('Informe a origem HTTPS do Relay');
  return url.origin + path;
}
function request(config: Config, path: string, body?: unknown): Promise<unknown> {
  const url = endpoint(config, path);
  if (!config.token.trim()) throw Error('Token necessário');
  return new Promise((resolve, reject) => GM_xmlhttpRequest({
    method: body ? 'POST' : 'GET', url, anonymous: true, redirect: 'error', timeout: 60000,
    headers: { Authorization: 'Bearer ' + config.token.trim(), 'Content-Type': 'application/json' },
    data: body ? JSON.stringify(body) : undefined,
    onload: (res) => {
      try {
        if (res.finalUrl && res.finalUrl !== url) throw Error('Redirecionamento inesperado');
        if (res.status < 200 || res.status >= 300) throw Error('HTTP ' + res.status);
        const value = JSON.parse(res.responseText);
        if (value.ok === false) throw Error('Relay recusou a operação');
        resolve(value);
      } catch (error) { reject(error); }
    },
    onerror: () => reject(Error('Falha de conexão')),
    ontimeout: () => reject(Error('Tempo limite')),
  }));
}
export function captureRelayAction(raw: string, method: string, body: unknown): Event | undefined {
  try {
    const url = new URL(raw, location.href);
    if (!['x.com', 'twitter.com', 'api.x.com', 'api.twitter.com'].includes(url.hostname) || method.toUpperCase() !== 'POST') return;
    const operation = url.pathname.match(/\/graphql\/[\w-]+\/(\w+)\/?$/)?.[1];
    const contract = operation && operations[operation];
    if (!contract || typeof body !== 'string') return;
    const variables = JSON.parse(body).variables;
    const id = variables?.tweet_id ?? variables?.tweetId;
    const account = accountId();
    if (typeof id !== 'string' || !/^\d+$/.test(id) || !/^\d+$/.test(account)) return;
    return { action: contract[0], field: contract[1], id, account };
  } catch { return; }
}
export function confirmRelayAction(event: Event, response: unknown) {
  const value = response as { errors?: unknown[]; data?: Record<string, unknown> } | null;
  if (!value || value.errors?.length || !value.data?.[event.field]) return;
  if (event.account !== accountId()) return;
  const key = event.account + ':' + event.id + ':' + event.action;
  if (pending.has(key)) return;
  pending.add(key);
  void (async () => {
    const config = await load(event.account);
    if (!config.enabled || !config[event.action] || event.account !== accountId()) return;
    status.set(event.account, 'Enviando mídia…');
    await request(config, '/resolve-and-send', {
      url: 'https://x.com/i/status/' + event.id,
      force: false, includeThumbnail: false,
      ...(config.channel.trim() ? { channel: config.channel.trim() } : {}),
      metadata: { source: 'x3', action: event.action },
    });
    status.set(event.account, 'Último envio confirmado');
  })().catch((error) => status.set(event.account, 'Falha: ' + String(error))).finally(() => pending.delete(key));
}
export function RelayPanel() {
  const [account, setAccount] = useState(accountId);
  const [config, setConfig] = useState(defaults);
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => {
      setAccount(accountId());
      const current = status.get(account);
      if (current) setMessage(current);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [account]);
  useEffect(() => {
    let active = true;
    setReady(false);
    setConfig(defaults);
    setMessage('');
    void load(account).then((value) => {
      if (active) { setConfig(value); setReady(/^\d+$/.test(account)); }
    }).catch(() => { if (active) setMessage('Falha ao carregar configurações'); });
    return () => { active = false; };
  }, [account]);
  const change = <K extends keyof Config,>(key: K, value: Config[K]) => setConfig((old) => ({ ...old, [key]: value }));
  return (
    <div style={{ border: '1px solid #71767b55', borderRadius: 16, padding: 12, margin: '12px 0' }}>
      <strong>Relay · Mídias</strong>
      <small>Envie mídias ao Telegram. Independente do Mosaico.</small>
      {(['enabled', 'retweet', 'bookmark', 'like'] as const).map((key) => (
        <label key={key}>
          <span>{{ enabled: 'Ativar Relay', retweet: 'Retweets', bookmark: 'Salvos', like: 'Likes' }[key]}</span>
          <input type="checkbox" role="switch" checked={config[key]} onChange={(e) => change(key, e.target.checked)} />
        </label>
      ))}
      {(['url', 'token', 'channel'] as const).map((key) => (
        <label key={key} style={{ display: 'block' }}>
          <span>{{ url: 'URL HTTPS', token: 'Token Relay', channel: 'Canal (opcional)' }[key]}</span>
          <input style={{ display: 'block', width: '100%', color: 'inherit', background: 'transparent', border: '1px solid #71767b66', padding: 8 }} type={key === 'token' ? 'password' : 'text'} value={config[key]} onChange={(e) => change(key, e.target.value)} />
        </label>
      ))}
      <button disabled={!ready} onClick={() => {
        void (async () => {
          if (account !== accountId()) throw Error('Conta alterada');
          if (config.enabled) { endpoint(config, '/channels'); if (!config.token.trim()) throw Error('Token necessário'); }
          await GM_setValue('relay:config:' + account, JSON.stringify(config));
          status.delete(account);
          setMessage('Configurações salvas');
        })().catch((error) => setMessage(String(error)));
      }}>Salvar</button>
      <button disabled={!ready} onClick={() => {
        status.delete(account);
        void request(config, '/channels').then(() => setMessage('Conexão autenticada')).catch((error) => setMessage(String(error)));
      }}>Testar conexão</button>
      <small role="status">{message}</small>
    </div>
  );
}
