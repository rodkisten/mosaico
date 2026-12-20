import type { RelayLike } from "./relay-likes";

type Obj = Record<string, unknown>;

function obj(value: unknown): Obj {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Obj)
    : {};
}

export function parseLikesPage(raw: unknown) {
  const data = obj(obj(raw).data);
  const user = obj(obj(data.user_result_by_rest_id ?? data.user).result);
  const timeline = obj(
    user.favorites_by_time_timeline_v2 ?? user.timeline_v2 ?? user.timeline,
  );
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
        /^(?:bottom)$/i.test(
          String(content.cursor_type ?? content.cursorType ?? ""),
        ) &&
        typeof content.value === "string"
      ) {
        cursor = content.value || undefined;
      }

      const item = obj(content.itemContent);
      if (item.promotedMetadata) continue;
      const wrapper = obj(item.tweet_results);
      const result = obj(wrapper.result);
      const tweet = obj(result.tweet ?? result);
      const id = tweet.rest_id ?? wrapper.rest_id;

      if (typeof id === "string" && /^\d{1,20}$/.test(id)) {
        rows.set(id, { id, url: "https://x.com/i/status/" + id });
      }
    }
  }

  return { rows: [...rows.values()], cursor };
}
