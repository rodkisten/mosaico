export function createDeliveryExecutor({ store, send }) {
  return async function execute(id) {
    const job = store.claim(id);

    if (!job) {
      return store.status(id);
    }

    let outcome;

    try {
      const result = await send(job);

      if (
        result?.ok === true &&
        /^[1-9]\d{0,19}$/.test(String(result.messageId))
      ) {
        outcome = {
          state: "sent",
          messageId: result.messageId,
        };
      } else if (result?.ok === false && result.definitive === true) {
        outcome = {
          state: "failed",
          error: "TELEGRAM_REJECTED",
        };
      } else {
        outcome = {
          state: "uncertain",
          error: "TELEGRAM_UNCONFIRMED",
        };
      }
    } catch {
      outcome = {
        state: "uncertain",
        error: "TELEGRAM_TRANSPORT_FAILURE",
      };
    }

    const completed = store.complete(id, outcome);

    if (!completed) {
      throw new Error("DELIVERY_FENCE_LOST");
    }

    return completed;
  };
}
