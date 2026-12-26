import { useEffect } from "react";
import { startLiveTheme } from "@rodkisten/uai-tokens/live-theme";
import { createConsumerTheme } from "@rodkisten/uai-tokens/presets";

function studioMode() {
  const root = document.documentElement;

  if (root.classList.contains("dark") || root.dataset.theme === "dark") {
    return "dark";
  }

  if (root.classList.contains("light") || root.dataset.theme === "light") {
    return "light";
  }

  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function StudioLiveTheme() {
  useEffect(() => {
    const root = document.documentElement;

    const live = startLiveTheme({
      consumer: "mosaico",
      target: root,
      fallback: createConsumerTheme("mosaico"),
      mode: studioMode,
      onUpdate: (theme) => {
        root.dataset.uaiVersion = theme.version;
      },
    });

    const observer = new MutationObserver(live.syncMode);

    observer.observe(root, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });

    const media = matchMedia("(prefers-color-scheme: dark)");

    media.addEventListener("change", live.syncMode);

    return () => {
      observer.disconnect();
      media.removeEventListener("change", live.syncMode);
      live.dispose();
      delete root.dataset.uaiVersion;
    };
  }, []);

  return null;
}
