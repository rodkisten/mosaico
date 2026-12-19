import type { RelayLike } from "./relay-likes";

type Obj = Record<string, unknown>;

function obj(value: unknown): Obj {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Obj)
    : {};
}

export function parseLikesPage(raw: unknown) {
  const data = obj(obj(raw).data);
  const user = obj(obj(data.user).result);
  const timeline = obj(user.timeline_v2 ?? user.timeline);
  const instructions = obj(timeline.timeline ?? timeline).instructions;

  if (!Array.isArray(instructions)) {
    throw Error("Resposta de curtidas não reconhecida.");
  }

  const rows = new Map<string, RelayLike>();
  let cursor: string | undefined;

  for (const instruction of instructions) {
    const entries = obj(instruction).entries;
    if (!Array.isArray(entries)) continue;

    for (const entry of entries) {
      const content = obj(obj(entry).content);

      if (
        content.cursorType === "Bottom" &&
        typeof content.value === "string"
      ) {
        cursor = content.value || undefined;
      }

      const item = obj(content.itemContent);
      if (item.promotedMetadata) continue;
      const result = obj(obj(item.tweet_results).result);
      const tweet = obj(result.tweet ?? result);
      const id = tweet.rest_id;

      if (typeof id === "string" && /^\d{1,20}$/.test(id)) {
        rows.set(id, { id, url: "https://x.com/i/status/" + id });
      }
    }
  }

  return { rows: [...rows.values()], cursor };
}
