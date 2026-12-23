import { createDeliveryStore } from "./delivery-store.mjs";
import { createDeliveryExecutor } from "./delivery-executor.mjs";
import { createDeliveryPump } from "./delivery-pump.mjs";
import { createDeliveryHandler } from "./delivery-http.mjs";
import { createLocalTelegramSender } from "./telegram-local.mjs";
import { createJobStore, createJobHandler } from "./jobs.mjs";
import { recoverUploads } from "./recover.mjs";
import { createGateway, readConfig } from "./server.mjs";

try {
  if (process.env.RELAY_BOT_RUNTIME_ENABLED !== "true") {
    throw new Error("RUNTIME_DISABLED");
  }

  const config = readConfig();
  const store = createJobStore(config.spool);

  const recovery = await recoverUploads(config.spool);

  console.log(
    JSON.stringify({
      component: "relay-bot-gateway",
      ...recovery,
    }),
  );

  const deliveries = createDeliveryStore(config.spool);
  const interrupted = deliveries.recover();

  console.log(
    JSON.stringify({
      component: "relay-bot-gateway",
      interruptedDeliveries: interrupted,
    }),
  );

  const execute = createDeliveryExecutor({
    store: deliveries,
    send: createLocalTelegramSender({
      config,
      jobStore: store,
    }),
  });

  const pump = createDeliveryPump({
    store: deliveries,
    execute,
    onError: (code) => console.error(code),
  });

  const handleUpload = createJobHandler(store);
  const handleDelivery = createDeliveryHandler({
    store: deliveries,
    pump,
  });

  const server = createGateway(config, {
    async handleJob(request, response, json) {
      return (
        (await handleUpload(request, response, json)) ||
        (await handleDelivery(request, response, json))
      );
    },
  });

  server.once("close", async () => {
    await pump.stop();
    deliveries.close();
    store.close();
  });

  server.on("error", () => {
    console.error("GATEWAY_LISTENER_FAILED");
    process.exitCode = 1;
  });

  server.listen(config.port, config.host, () => {
    pump.start();
    console.log(
      JSON.stringify({
        component: "relay-bot-gateway",
        state: "listening",
        host: config.host,
        port: config.port,
        protocol: 1,
      }),
    );
  });

  function shutdown() {
    server.close();
    server.closeAllConnections();
  }

  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
} catch {
  console.error("GATEWAY_CONFIGURATION_INVALID");
  process.exitCode = 78;
}
