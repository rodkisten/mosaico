import { useLayoutEffect } from "react";
import { installConsumerTheme } from "./uai-consumer-runtime";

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
  useLayoutEffect(() => {
    const root = document.documentElement;

    const live = installConsumerTheme({
      consumer: "mosaico",
      target: root,
      mode: studioMode,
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
