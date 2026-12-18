import { debug } from "./debug";
export function inspectNext(onDone: () => void) {
  const overlay = document.createElement("div");
  overlay.style.cssText =
    "position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #1d9bf0;background:#1d9bf022;box-sizing:border-box";
  document.body.append(overlay);
  const move = (e: PointerEvent) => {
    if (!(e.target instanceof Element)) return;
    const r = e.target.getBoundingClientRect();
    Object.assign(overlay.style, {
      left: r.left + "px",
      top: r.top + "px",
      width: r.width + "px",
      height: r.height + "px",
    });
  };
  const cleanup = () => {
    document.removeEventListener("pointermove", move, true);
    document.removeEventListener("click", pick, true);
    document.removeEventListener("keydown", cancel, true);
    clearTimeout(timer);
    overlay.remove();
    onDone();
  };
  const cancel = (e: KeyboardEvent) => {
    if (e.key === "Escape") cleanup();
  };
  const pick = (e: MouseEvent) => {
    if (!(e.target instanceof Element)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    let node: Element | null = e.target;
    for (let depth = 0; node && depth < 5; depth++, node = node.parentElement) {
      const tag = node.localName;
      const attrs = ["role", "aria-label", "data-testid", "href"].flatMap(
        (key) => {
          const value = node?.getAttribute(key);
          return value && !value.includes("?") && !value.includes("#")
            ? [tag + "[" + key + "=" + CSS.escape(value) + "]"]
            : [];
        },
      );
      for (const selector of [tag, ...attrs]) {
        try {
          debug(
            "inspector",
            "ok",
            selector,
            "depth " +
              depth +
              " · " +
              document.querySelectorAll(selector).length +
              " matches",
          );
        } catch {
          debug("inspector", "error", selector, "invalid selector");
        }
      }
    }
    cleanup();
  };
  document.addEventListener("pointermove", move, true);
  document.addEventListener("click", pick, true);
  document.addEventListener("keydown", cancel, true);
  const timer = window.setTimeout(cleanup, 30000);
}
