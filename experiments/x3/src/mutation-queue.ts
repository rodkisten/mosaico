import { accountId } from './list-cache';

let tail: Promise<unknown> = Promise.resolve();
let nextAt = 0;
let failures = 0;

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

export function deferMutations(until: number) {
  nextAt = Math.max(nextAt, until);
}

export function enqueueMutation<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  const owner = accountId();
  const execute = async () => {
    signal.throwIfAborted();
    if (!owner || owner !== accountId()) throw Error('Conta alterada');
    await wait(Math.max(0, nextAt - Date.now()) + 750 + Math.random() * 500, signal);
    signal.throwIfAborted();
    if (owner !== accountId()) throw Error('Conta alterada');
    try {
      const result = await run();
      failures = 0;
      return result;
    } catch (error) {
      if (!signal.aborted) failures = Math.min(failures + 1, 6);
      throw error;
    } finally {
      deferMutations(Date.now() + Math.min(60000, 1000 * 2 ** failures));
    }
  };
  const job = tail.then(execute, execute);
  tail = job.catch(() => {});
  return job;
}
