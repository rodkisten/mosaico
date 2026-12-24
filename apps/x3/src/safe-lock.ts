const localTails = new Map<string, Promise<unknown>>();

async function localLock<T>(
  name: string,
  run: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const previous = localTails.get(name) ?? Promise.resolve();

  const execute = async () => {
    signal?.throwIfAborted();
    return run();
  };

  const job = previous.then(execute, execute);
  const tail = job.catch(() => {});

  localTails.set(name, tail);

  try {
    return await job;
  } finally {
    if (localTails.get(name) === tail) {
      localTails.delete(name);
    }
  }
}

export async function withSafeLock<T>(
  name: string,
  run: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();

  let entered = false;

  try {
    const locks = globalThis.navigator?.locks;

    if (locks) {
      return await locks.request(
        name,
        { mode: "exclusive", signal },
        async () => {
          entered = true;
          signal?.throwIfAborted();
          return run();
        },
      );
    }
  } catch (error) {
    signal?.throwIfAborted();

    const unsupported =
      error instanceof Error &&
      (error.name === "NotSupportedError" || error.name === "SecurityError");

    if (entered || !unsupported) {
      throw error;
    }
  }

  return localLock(name, run, signal);
}
