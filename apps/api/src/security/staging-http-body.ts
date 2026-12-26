export const MAX_STAGING_HTTP_BYTES = 192 * 1024;

export async function readStagingBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();

  if (!reader) return null;

  const decoder = new TextDecoder("utf-8", { fatal: true });

  let bytes = 0;
  let body = "";

  try {
    for (;;) {
      const chunk = await reader.read();

      if (chunk.done) break;

      bytes += chunk.value.byteLength;

      if (bytes > MAX_STAGING_HTTP_BYTES) {
        await reader.cancel();
        return null;
      }

      body += decoder.decode(chunk.value, { stream: true });
    }

    body += decoder.decode();

    return JSON.parse(body) as unknown;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}
