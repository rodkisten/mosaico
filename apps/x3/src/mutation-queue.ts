import { debug } from "./debug";
import { accountId } from "./list-cache";

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal.addEventListener("abort", abort, { once: true });
  });
}

function createQueue(scope: "x" | "mosaico") {
  let tail: Promise<unknown> = Promise.resolve();
  let nextAt = 0;
  let failures = 0;

  function deferMutations(until: number) {
    nextAt = Math.max(nextAt, until);
  }

  function enqueueMutation<T>(
    signal: AbortSignal,
    run: () => Promise<T>,
    operation = "Operação",
  ): Promise<T> {
    const owner = accountId();
    const trace = crypto.randomUUID();
    const queuedAt = performance.now();
    debug(
      scope === "x" ? "mutation" : "mosaico-mutation",
      "queued",
      trace,
      operation + " · Aguardando fila",
    );
    const execute = async () => {
      signal.throwIfAborted();
      if (!owner || owner !== accountId()) throw Error("Conta alterada");
      const delay = Math.ceil(
        Math.max(0, nextAt - Date.now()) +
          (scope === "x" ? 750 + Math.random() * 500 : 0),
      );
      debug(
        scope === "x" ? "mutation" : "mosaico-mutation",
        "waiting",
        trace,
        "Delay + cooldown: " + delay + "ms",
      );
      if (delay > 0) await wait(delay, signal);
      signal.throwIfAborted();
      if (owner !== accountId()) throw Error("Conta alterada");
      try {
        debug(
          scope === "x" ? "mutation" : "mosaico-mutation",
          "attempt",
          trace,
          "Fila: " + Math.round(performance.now() - queuedAt) + "ms",
        );
        const started = performance.now();
        const result = await run();
        debug(
          scope === "x" ? "mutation" : "mosaico-mutation",
          "ok",
          trace,
          "Resposta validada em " +
            Math.round(performance.now() - started) +
            "ms",
        );
        failures = 0;
        return result;
      } catch (error) {
        if (!signal.aborted) failures = Math.min(failures + 1, 6);
        throw error;
      } finally {
        if (scope === "x" || failures > 0)
          deferMutations(Date.now() + Math.min(60000, 1000 * 2 ** failures));
      }
    };
    const coordinated = async () => {
      if (!navigator.locks) return execute();
      return navigator.locks.request(
        "x3-mutations:" + (scope === "x" ? "" : scope + ":") + owner,
        { signal },
        async () => {
          const key =
            "x3:mutation-next:" + (scope === "x" ? "" : scope + ":") + owner;
          try {
            deferMutations(Number(localStorage.getItem(key)) || 0);
          } catch {}
          try {
            return await execute();
          } finally {
            try {
              localStorage.setItem(key, String(nextAt));
            } catch {}
          }
        },
      );
    };
    const job = tail.then(coordinated, coordinated);
    tail = job.catch(() => {});
    return job.catch((error) => {
      debug(
        scope === "x" ? "mutation" : "mosaico-mutation",
        signal.aborted ? "cancelled" : "error",
        trace,
        operation + " · " + String(error),
      );
      throw error;
    });
  }

  return { enqueueMutation, deferMutations };
}
const x = createQueue("x");
const mosaico = createQueue("mosaico");
export const { enqueueMutation, deferMutations } = x;
export const {
  enqueueMutation: enqueueMosaicoMutation,
  deferMutations: deferMosaicoMutations,
} = mosaico;
