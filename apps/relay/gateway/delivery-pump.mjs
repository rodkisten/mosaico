export function createDeliveryPump({
  store,
  execute,
  onError = () => {},
  intervalMs = 1000,
}) {
  let active = null;
  let timer = null;
  let stopped = false;

  function tick() {
    if (stopped || active) {
      return active || Promise.resolve();
    }

    active = Promise.resolve()
      .then(async () => {
        const id = store.nextPending();

        if (id) {
          await execute(id);
        }
      })
      .catch(() => {
        onError("DELIVERY_PUMP_FAILED");
      })
      .finally(() => {
        active = null;
      });

    return active;
  }

  return {
    tick,

    start() {
      if (stopped || timer) return;

      timer = setInterval(() => {
        void tick();
      }, intervalMs);

      void tick();
    },

    async stop() {
      stopped = true;

      if (timer) {
        clearInterval(timer);
        timer = null;
      }

      await active;
    },
  };
}
