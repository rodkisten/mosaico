import type { Member } from './list-cache';

type Obj = Record<string, unknown>;

const obj = (value: unknown): Obj =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? value as Obj
    : {};

export function parseRelayUsers(
  raw: unknown,
  listId: string,
  kind: 'members' | 'subscribers',
) {
  const list = obj(obj(obj(raw).data).list_by_rest_id_v2);
  const timeline = obj(obj(list[kind + '_timeline']).timeline);

  if (!Array.isArray(timeline.instructions))
    throw Error('Timeline Relay inválida');

  const members = new Map<string, Member>();
  let cursor: string | undefined;
  let terminated = false;

  for (const rawInstruction of timeline.instructions) {
    const instruction = obj(rawInstruction);

    if (
      instruction.__typename === 'TimelineTerminateTimeline' &&
      instruction.direction === 'Bottom'
    ) terminated = true;

    const entries = Array.isArray(instruction.entries)
      ? instruction.entries
      : [];

    for (const entry of entries) {
      const content = obj(obj(entry).content);

      if (
        content.cursor_type === 'Bottom' &&
        typeof content.value === 'string'
      ) cursor = content.value;

      const item = obj(content.itemContent);
      const result = obj(obj(item.user_results).result);
      const core = obj(result.core);
      const id = result.rest_id;
      const handle = core.screen_name;

      if (
        result.__typename !== 'User' ||
        typeof id !== 'string' ||
        !/^\d+$/.test(id) ||
        typeof handle !== 'string' ||
        !/^[A-Za-z0-9_]{1,15}$/.test(handle)
      ) continue;

      members.set(id, {
        listId,
        userId: id,
        handle,
        name: typeof core.name === 'string' ? core.name : handle,
        avatar: typeof obj(result.avatar).image_url === 'string'
          ? String(obj(result.avatar).image_url)
          : undefined,
      });
    }
  }

  return {
    members: [...members.values()],
    cursor: terminated ? undefined : cursor,
    terminated,
  };
}
