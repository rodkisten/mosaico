import { installConsumerTheme } from "./uai-consumer-runtime";

export function installX3LiveTheme(host: HTMLElement) {
  const live = installConsumerTheme({
    consumer: "x3",
    target: host,
    mode: () => (host.dataset.theme === "light" ? "light" : "dark"),
  });

  const observer = new MutationObserver(live.syncMode);

  observer.observe(host, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  const removal = new MutationObserver(() => {
    if (host.isConnected) return;

    observer.disconnect();
    removal.disconnect();
    live.dispose();
  });

  removal.observe(document.body, {
    childList: true,
  });
}
