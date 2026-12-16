// Local bounded diagnostic archive, scoped to the current signed-in account.
import { accountId, read, save } from './list-cache';
export async function restoreNetwork<T>(fallback: T) {
  return read('network-diagnostics-v2', fallback, accountId());
}
export async function persistNetwork<T>(value: T) {
  const account = accountId();
  if (account) await save('network-diagnostics-v2', value, account);
}
