import {
  claimRuntime,
  identity,
  selectedChannel,
  switchChannel,
} from "./channel";

function start() {
  if (!claimRuntime()) return;

  performance.mark("x3:bootstrap-start");

  void import("./main").catch((error) => {
    document.documentElement?.setAttribute("data-x3-bootstrap-error", "true");

    console.error(`[X3 ${identity.branch}] Bootstrap failed`, error);
  });
}

if (document.documentElement) {
  start();
} else {
  const observer = new MutationObserver(() => {
    if (!document.documentElement) return;

    observer.disconnect();
    start();
  });

  observer.observe(document, {
    childList: true,
  });
}

function recoverMissingChannel() {
  if (!identity.stable) return;

  window.setTimeout(() => {
    const root = document.documentElement;

    if (
      !root ||
      (root.hasAttribute("data-x3-runtime-owner") &&
        !root.hasAttribute("data-x3-bootstrap-error")) ||
      selectedChannel() === "main" ||
      !document.body
    ) {
      return;
    }

    if (document.getElementById("x3-channel-recovery")) return;

    const button = document.createElement("button");

    button.id = "x3-channel-recovery";
    button.type = "button";
    button.textContent = "X3 · Voltar à Stable";

    Object.assign(button.style, {
      position: "fixed",
      bottom: "24px",
      left: "50%",
      transform: "translateX(-50%)",
      zIndex: "2147483647",
      border: "1px solid #71767b",
      borderRadius: "999px",
      padding: "12px 20px",
      background: "#16181c",
      color: "#ffffff",
      fontSize: "14px",
      fontWeight: "600",
      cursor: "pointer",
    });

    button.addEventListener("click", () => {
      switchChannel("main");
    });

    document.body.append(button);
  }, 3000);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", recoverMissingChannel, {
    once: true,
  });
} else {
  recoverMissingChannel();
}
