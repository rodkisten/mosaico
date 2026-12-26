import { startLiveTheme } from "@rodkisten/uai-tokens/live-theme";
import { createConsumerTheme } from "@rodkisten/uai-tokens/presets";

export function installX3LiveTheme(host: HTMLElement) {
  const live = startLiveTheme({
    consumer: "x3",
    target: host,
    fallback: createConsumerTheme("x3"),
    mode: () => (host.dataset.theme === "light" ? "light" : "dark"),
    onUpdate: (theme) => {
      host.dataset.uaiVersion = theme.version;
    },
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
