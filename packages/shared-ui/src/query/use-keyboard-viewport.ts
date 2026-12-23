import { useEffect, useState } from "react";
import {
  resolveKeyboardViewport,
  type KeyboardViewportState,
} from "./keyboard-viewport";

const closed: KeyboardViewportState = {
  open: false,
  inset: 0,
};

function hasEditableFocus(): boolean {
  const element = document.activeElement;

  if (!(element instanceof HTMLElement)) {
    return false;
  }

  if (element.isContentEditable) {
    return true;
  }

  if (element instanceof HTMLTextAreaElement) {
    return !element.disabled && !element.readOnly;
  }

  if (!(element instanceof HTMLInputElement)) {
    return false;
  }

  return (
    !element.disabled &&
    !element.readOnly &&
    ["text", "search", "email", "url", "tel", "password", "number"].includes(
      element.type,
    )
  );
}

export function useKeyboardViewport() {
  const [state, setState] = useState<KeyboardViewportState>(closed);

  useEffect(() => {
    const viewport = window.visualViewport;

    if (!viewport) {
      return;
    }

    const pointer = window.matchMedia("(pointer: coarse)");

    let frame = 0;

    const update = () => {
      cancelAnimationFrame(frame);

      frame = requestAnimationFrame(() => {
        const next = resolveKeyboardViewport({
          layoutHeight: window.innerHeight,
          visualHeight: viewport.height,
          visualOffsetTop: viewport.offsetTop,
          scale: viewport.scale,
          editableFocused: hasEditableFocus(),
          coarsePointer: pointer.matches,
        });

        setState((previous) =>
          previous.open === next.open && previous.inset === next.inset
            ? previous
            : next,
        );
      });
    };

    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);

    document.addEventListener("focusin", update);
    document.addEventListener("focusout", update);
    pointer.addEventListener("change", update);

    update();

    return () => {
      cancelAnimationFrame(frame);

      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);

      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", update);
      pointer.removeEventListener("change", update);
    };
  }, []);

  return state;
}
