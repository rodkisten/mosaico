import {
  CAPTURED_OPERATIONS,
  RELAY_LIST_VARIABLES,
  LIKES_RELAY_FLAGS,
} from "./graphql-catalog";
import { accountId, read, save } from "./list-cache";

export type Operation = {
  operation: string;
  queryId: string;
  method: string;
  endpoint?: string;
  relayFlags?: Record<string, boolean | number | null>;
  features: Record<string, boolean>;
  variables?: Record<string, string>;
  at: number;
  source: "bundle" | "network";
  verified: boolean;
};
const rejected = new Set<string>();
const entries = new Map<string, Operation>();
let account = "";
let ready: Promise<void> = Promise.resolve();
let dirty = false;
function scope() {
  const current = accountId();
  if (current === account) return;
  account = current;
  entries.clear();
  rejected.clear();
  dirty = false;
  ready = current
    ? read<Operation[]>("graphql-registry", [], current)
        .then((old) => {
          if (account !== current || accountId() !== current) return;
          for (const op of old) merge(op);
        })
        .catch(() => {})
    : Promise.resolve();
}
function completeLikesFlags(op: Operation) {
  const flags = op.relayFlags;
  return Boolean(
    flags &&
    Object.keys(LIKES_RELAY_FLAGS).every(
      (key) => typeof flags[key] === "boolean",
    ) &&
    Object.hasOwn(
      flags,
      "__relay_internal__pv__xclientsfeaturestweetsportspostcontextenabledrelayprovider",
    ),
  );
}

function merge(op: Operation) {
  if (!/^[\w-]{8,64}$/.test(op.queryId) || !/^\w+$/.test(op.operation)) return;
  const key = op.operation + ":" + op.queryId + ":" + op.method;
  const old = entries.get(key);
  const freshLikes =
    op.operation === "likesQuery" &&
    op.method === "GET" &&
    op.source === "network" &&
    completeLikesFlags(op) &&
    (!old || op.at >= old.at);
  if (
    old &&
    !freshLikes &&
    ((old.verified && !op.verified) ||
      (old.verified === op.verified && old.at > op.at))
  )
    return;
  entries.set(key, {
    ...old,
    ...op,
    relayFlags: { ...old?.relayFlags, ...op.relayFlags },
    variables: { ...old?.variables, ...op.variables },
  });
  if (entries.size > 2000) entries.delete(entries.keys().next().value!);
}
export function observeOperation(op: Operation) {
  scope();
  if (!account) return;
  if (
    op.verified ||
    (op.operation === "likesQuery" &&
      op.method === "GET" &&
      op.source === "network" &&
      completeLikesFlags(op))
  ) {
    rejected.delete(op.queryId);
  } else if (rejected.has(op.queryId)) return;
  merge(op);
  dirty = true;
}
export function catalog() {
  scope();
  return [...entries.values()].sort((a, b) => b.at - a.at);
}
export async function resolveOperation(name: string, method: string) {
  scope();
  const owner = account;
  await ready;
  if (!owner || owner !== accountId() || owner !== account) return undefined;
  const observed = catalog()
    .filter(
      (op) =>
        !rejected.has(op.queryId) &&
        op.operation === name &&
        op.method === method &&
        (op.verified || (method === "GET" && op.source === "network")),
    )
    .sort((a, b) =>
      name === "likesQuery" && method === "GET"
        ? b.at - a.at
        : Number(b.verified) - Number(a.verified) || b.at - a.at,
    )[0];
  if (observed) return observed;
  if (
    method !== "GET" &&
    !(
      method === "POST" &&
      [
        "CreateRetweet",
        "retweetButtonUnretweetMutation",
        "ListMemberAdd",
        "setListMembershipRemoveMutation",
      ].includes(name)
    )
  )
    return undefined;
  const seed = CAPTURED_OPERATIONS.find(
    (op) =>
      op.operation === name &&
      op.method === method &&
      !rejected.has(op.queryId),
  );
  if (!seed || (method === "POST" && !seed.verified)) return undefined;
  const relayFlags =
    name === "listsManagementQuery" || name === "listMembersQuery"
      ? Object.fromEntries(
          Object.entries(RELAY_LIST_VARIABLES).filter(
            (entry): entry is [string, boolean] =>
              typeof entry[1] === "boolean",
          ),
        )
      : name === "likesQuery"
        ? LIKES_RELAY_FLAGS
        : name === "UserByScreenName"
          ? {
              withIdentity: true,
              __relay_internal__pv__xclientsfeaturesappviewercansendmoneyrelayprovider: false,
              __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: true,
            }
          : {};
  return {
    ...seed,
    relayFlags,
    features: {},
    at: Date.parse("2026-12-17"),
    source: "network" as const,
    verified: seed.verified,
  };
}
export function invalidateOperation(name: string, id: string) {
  scope();
  rejected.add(id);
  for (const [key, op] of entries)
    if (op.operation === name && op.queryId === id) entries.delete(key);
  dirty = true;
}
export async function flushRegistry() {
  scope();
  await ready;
  if (!dirty || !account || account !== accountId()) return;
  const owner = account;
  dirty = false;
  try {
    await save("graphql-registry", catalog(), owner);
  } catch {
    if (account === owner) dirty = true;
  }
}
