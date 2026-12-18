import { findListImage } from "./list-image.ts";
type Obj = Record<string, unknown>;

const obj = (value: unknown): Obj =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Obj)
    : {};

const array = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

export type RelayList = {
  id: string;
  name: string;
  ownerHandle?: string;
  ownerId?: string;
  image?: string;
  followed?: boolean;
  ownership: "owned" | "external" | "unknown";
};

export function parseRelayLists(raw: unknown, account: string) {
  const viewer = obj(obj(obj(raw).data).viewer_v2);
  const timeline = obj(obj(viewer.list_management_timeline).timeline);

  if (!Array.isArray(timeline.instructions))
    throw Error("Invalid Relay list timeline");

  const lists = new Map<string, RelayList>();
  let cursor: string | undefined;
  let terminated = false;

  function readItem(raw: unknown) {
    const item = obj(obj(raw).item);
    const list = obj(obj(item.itemContent).list);
    const result = obj(obj(list.owner_results).result);
    const owner =
      result.__typename === "UserWithVisibilityResults"
        ? obj(result.user)
        : result;
    const core = obj(owner.core);

    if (
      typeof list.rest_id !== "string" ||
      !/^\d+$/.test(list.rest_id) ||
      typeof list.name !== "string"
    )
      return;

    const ownerId = [
      owner.rest_id,
      owner.id,
      list.user_id_str,
      list.owner_id,
      obj(owner.legacy).id_str,
    ].find(
      (value): value is string =>
        typeof value === "string" && /^\d+$/.test(value),
    );
    const ownerHandle =
      core.screen_name ?? obj(owner.legacy).screen_name ?? owner.screen_name;

    lists.set(list.rest_id, {
      id: list.rest_id,
      name: list.name,
      ownerId,
      image:
        findListImage(list.custom_banner_media_results) ??
        findListImage(list.default_banner_media),
      followed:
        typeof list.following === "boolean" ? list.following : undefined,
      ownerHandle: typeof ownerHandle === "string" ? ownerHandle : undefined,
      ownership:
        !ownerId || !account
          ? "unknown"
          : ownerId === account
            ? "owned"
            : "external",
    });
  }

  for (const raw of timeline.instructions) {
    const instruction = obj(raw);

    if (
      instruction.direction === "Bottom" &&
      instruction.__typename === "TimelineTerminateTimeline"
    )
      terminated = true;

    for (const item of array(instruction.module_items)) readItem(item);

    for (const rawEntry of array(instruction.entries)) {
      const content = obj(obj(rawEntry).content);

      for (const item of array(content.items)) readItem(item);

      if (content.cursor_type === "Bottom" && typeof content.value === "string")
        cursor = content.value;
    }
  }

  return {
    lists: [...lists.values()],
    cursor: terminated ? undefined : cursor,
    terminated,
  };
}
