import { findListImage } from './list-image.ts';
type Obj = Record<string, unknown>;

const obj = (value: unknown): Obj =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Obj) : {};

const array = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export type RelayList = {
  id: string;
  name: string;
  ownerHandle?: string;
  ownerId?: string;
  image?: string;
  followed?: boolean;
  ownership: 'owned' | 'external' | 'unknown';
};

export function parseRelayLists(raw: unknown, account: string) {
  const viewer = obj(obj(obj(raw).data).viewer_v2);
  const timeline = obj(obj(viewer.list_management_timeline).timeline);

  if (!Array.isArray(timeline.instructions)) throw Error('Invalid Relay list timeline');

  const lists = new Map<string, RelayList>();
  let cursor: string | undefined;
  let terminated = false;

  function readItem(raw: unknown) {
    const item = obj(obj(raw).item);
    const list = obj(obj(item.itemContent).list);
    const owner = obj(obj(list.owner_results).result);
    const core = obj(owner.core);

    if (
      typeof list.rest_id !== 'string' ||
      !/^\d+$/.test(list.rest_id) ||
      typeof list.name !== 'string'
    )
      return;

    const ownerId =
      typeof owner.rest_id === 'string' && /^\d+$/.test(owner.rest_id) ? owner.rest_id : undefined;

    lists.set(list.rest_id, {
      id: list.rest_id,
      name: list.name,
      ownerId,
      image:
        findListImage(list.custom_banner_media_results) ?? findListImage(list.default_banner_media),
      followed: typeof list.following === 'boolean' ? list.following : undefined,
      ownerHandle: typeof core.screen_name === 'string' ? core.screen_name : undefined,
      ownership: !ownerId || !account ? 'unknown' : ownerId === account ? 'owned' : 'external',
    });
  }

  for (const raw of timeline.instructions) {
    const instruction = obj(raw);

    if (
      instruction.direction === 'Bottom' &&
      instruction.__typename === 'TimelineTerminateTimeline'
    )
      terminated = true;

    for (const item of array(instruction.module_items)) readItem(item);

    for (const rawEntry of array(instruction.entries)) {
      const content = obj(obj(rawEntry).content);

      for (const item of array(content.items)) readItem(item);

      if (content.cursor_type === 'Bottom' && typeof content.value === 'string')
        cursor = content.value;
    }
  }

  return {
    lists: [...lists.values()],
    cursor: terminated ? undefined : cursor,
    terminated,
  };
}
