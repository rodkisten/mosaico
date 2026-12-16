import { accountId, read, save } from './list-cache';

export type Operation = {
  operation: string;
  queryId: string;
  method: string;
  endpoint?: string;
  relayFlags?: Record<string, boolean>;
  features: Record<string, boolean>;
  variables?: Record<string, string>;
  at: number;
  source: 'bundle' | 'network';
  verified: boolean;
};
const entries = new Map<string, Operation>();
const MAX_OPERATION_AGE_MS = 24 * 60 * 60 * 1000;
let account = '';
let ready: Promise<void> = Promise.resolve();
let dirty = false;
function scope() {
  const current = accountId();
  if (current === account) return;
  account = current;
  entries.clear();
  dirty = false;
  ready = current
    ? read<Operation[]>('graphql-registry', [], current)
        .then((old) => {
          if (account !== current || accountId() !== current) return;
          for (const op of old) merge(op);
        })
        .catch(() => {})
    : Promise.resolve();
}
function merge(op: Operation) {
  if (!/^[\w-]{8,64}$/.test(op.queryId) || !/^\w+$/.test(op.operation)) return;
  const key = op.operation + ':' + op.queryId + ':' + op.method;
  const old = entries.get(key);
  if (
    old &&
    ((old.verified && !op.verified && old.at >= op.at) ||
      (old.verified === op.verified && old.at > op.at))
  )
    return;
  entries.set(key, op);
  if (entries.size > 2000) entries.delete(entries.keys().next().value!);
}
export function observeOperation(op: Operation) {
  scope();
  if (!account) return;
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
  const cutoff = Date.now() - MAX_OPERATION_AGE_MS;
  return catalog()
    .filter(
      (op) =>
        op.at >= cutoff &&
        op.operation === name &&
        op.method === method &&
        (op.verified || (method === 'GET' && op.source === 'network')),
    )
    .sort((a, b) => b.at - a.at || Number(b.verified) - Number(a.verified))[0];
}
export function invalidateOperation(name: string, id: string) {
  scope();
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
    await save('graphql-registry', catalog(), owner);
  } catch {
    if (account === owner) dirty = true;
  }
}
