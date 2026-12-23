import { createGateway, readConfig } from "./server.mjs";

try {
  const config = readConfig();
  const server = createGateway(config);

  server.on("error", () => {
    console.error("GATEWAY_LISTENER_FAILED");
    process.exitCode = 1;
  });

  server.listen(config.port, config.host, () => {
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
