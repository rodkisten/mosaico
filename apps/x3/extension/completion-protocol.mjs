import { complete } from "./completion.mjs";

const empty = () => ({ items: [] });

export function resolveCompletionRequest(request) {
  if (!request || typeof request !== "object" || Array.isArray(request)) {
    return empty();
  }

  const words = request.words ?? request.args ?? [];
  const prefix = request.prefix ?? request.current ?? "";

  if (
    !Array.isArray(words) ||
    words.some((word) => typeof word !== "string") ||
    typeof prefix !== "string"
  ) {
    return empty();
  }

  const cursor = request.cursor;

  const args =
    Number.isInteger(cursor) && cursor >= 0
      ? words.slice(0, cursor)
      : [...words];

  return complete(args, prefix);
}

export async function readCompletion(input = process.stdin) {
  let size = 0;
  const chunks = [];

  try {
    for await (const chunk of input) {
      const buffer = Buffer.from(chunk);

      size += buffer.length;

      if (size > 65536) {
        return empty();
      }

      chunks.push(buffer);
    }

    const request = JSON.parse(Buffer.concat(chunks).toString("utf8"));

    return resolveCompletionRequest(request);
  } catch {
    return empty();
  }
}
