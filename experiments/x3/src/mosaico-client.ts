const BASE = 'https://dev.mosaico.migos.club/v1';
declare function GM_getValue(key: string, fallback: string): string | Promise<string>;
declare function GM_setValue(key: string, value: string): void | Promise<void>;
declare function GM_xmlhttpRequest(options: {
  method: string;
  url: string;
  headers: Record<string, string>;
  data?: string;
  anonymous: boolean;
  timeout: number;
  redirect: 'error';
  onload: (response: { status: number; responseText: string; finalUrl?: string }) => void;
  onerror: () => void;
  ontimeout: () => void;
}): unknown;

export async function configureMosaico(account: string, token: string) {
  if (!/^\d+$/.test(account)) throw Error('Conta indisponível');
  await GM_setValue('mosaico:token:' + account, token.trim());
}

export async function hasMosaicoCredential(account: string): Promise<boolean> {
  if (!/^\d+$/.test(account)) return false;
  return Boolean(await GM_getValue('mosaico:token:' + account, ''));
}

export async function mosaicoRequest<T>(
  account: string,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
): Promise<T> {
  if (!/^\d+$/.test(account)) throw Error('Conta indisponível');
  if (!/^\/[a-zA-Z0-9_/?=&%-]+$/.test(path) || path.includes('..'))
    throw Error('Endpoint inválido');
  const token = await GM_getValue('mosaico:token:' + account, '');
  if (!token) throw Error('Configure a credencial Mosaico');
  return new Promise<T>((resolve, reject) => {
    GM_xmlhttpRequest({
      method,
      url: BASE + path,
      anonymous: true,
      timeout: 30000,
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      data: body === undefined ? undefined : JSON.stringify(body),
      onload: (response) => {
        if (response.finalUrl && !response.finalUrl.startsWith(BASE + '/')) {
          reject(Error('Redirecionamento inesperado'));
          return;
        }
        if (response.status < 200 || response.status >= 300) {
          reject(Error('Mosaico HTTP ' + response.status));
          return;
        }
        try {
          resolve(JSON.parse(response.responseText) as T);
        } catch {
          reject(Error('Resposta Mosaico inválida'));
        }
      },
      onerror: () => reject(Error('Mosaico indisponível')),
      ontimeout: () => reject(Error('Tempo limite Mosaico')),
    });
  });
}
