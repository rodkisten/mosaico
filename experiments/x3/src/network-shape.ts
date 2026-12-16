// Bounded structural metadata only; never retain payload values.
export function responseShape(value: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  let budget = 500;

  function visit(v: unknown, path: string, depth: number) {
    if (budget-- <= 0 || depth > 8) return;
    result[path] = v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v;
    if (Array.isArray(v)) {
      if (v.length) visit(v[0], path + '[]', depth + 1);
    } else if (v && typeof v === 'object') {
      for (const [k, item] of Object.entries(v)) {
        if (budget <= 0) break;
        if (k.length > 0 && k.length <= 128) {
          visit(item, path + '.' + k, depth + 1);
        }
      }
    }
  }

  visit(value, '$', 0);
  return result;
}

export async function inspectResponse(res: Response) {
  if (!/json/i.test(res.headers.get('content-type') ?? '')) return;
  const maxBytes = 1048576; // 1 MB
  const size = Number(res.headers.get('content-length'));
  if (size > maxBytes) return;

  const reader = res.clone().body?.getReader();
  if (!reader) return;

  let total = 0;
  const decoder = new TextDecoder();
  let text = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        void reader.cancel().catch(() => {});
        return;
      }
      text += decoder.decode(value, { stream: true });
    }
    return responseShape(JSON.parse(text + decoder.decode()));
  } finally {
    reader.releaseLock();
  }
}
