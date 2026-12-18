import { useRuntime } from "@/userscripts/rodx-studio/core/runtime.js";
import { NATIVE_X_SELECTORS } from "@/selectors.js";
import { nativeSearch } from "@/userscripts/rodx-studio/feeds/local-limits.js";
import { QueryEngine } from "@/userscripts/rodx-studio/search/query-compiler.js";
import { showRodxToast } from "@/userscripts/rodx-studio/ui/runtime.tsx";

export function initializeDeckNativeQueryTags() {
  const Studio = useRuntime();
  const nativeQueryTags = (() => {
    const pending = [];
    const input = () =>
      document.querySelector(NATIVE_X_SELECTORS.nestedNativeSearchInput);
    const current = () => input()?.value || nativeSearch()?.query || "";
    const set = (value) => {
      const field = input();
      if (!field) {
        return false;
      }
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      if (setter) {
        setter.call(field, value);
      } else {
        field.value = value;
      }
      try {
        field.dispatchEvent(
          new InputEvent("input", {
            bubbles: true,
            inputType: "insertReplacementText",
            data: value,
          }),
        );
      } catch {
        field.dispatchEvent(
          new Event("input", {
            bubbles: true,
          }),
        );
      }
      field.dispatchEvent(
        new Event("change", {
          bubbles: true,
        }),
      );
      return true;
    };
    const route = () => {
      const nav = document.querySelector(
        NATIVE_X_SELECTORS.exploreSidebarLinks,
      );
      if (nav) {
        nav.click();
      } else {
        showRodxToast("Abra a busca do X para editar as hashtags.", "info");
      }
    };
    const modify = (words, mode = "add") => {
      const values = Array.isArray(words) ? words : [words];
      try {
        if (!input()) {
          pending.push({
            words: values,
            mode,
            at: Date.now(),
          });
          route();
          return;
        }
        const next = QueryEngine.batch(current(), values, mode);
        if (next !== current()) {
          set(next);
        }
        Studio.services.resultEnhancer?.syncTags();
        showRodxToast(
          mode === "exclude"
            ? `${values.length} termo(s) excluído(s) da busca`
            : `${values.length} termo(s) adicionado(s) com OR`,
        );
      } catch (error) {
        showRodxToast(error.message, "error");
      }
    };
    const flush = () => {
      if (!input()) {
        return;
      }
      for (const item of pending.splice(0)) {
        if (Date.now() - item.at < 16000) {
          modify(item.words, item.mode);
        }
      }
    };
    Studio.ctx.listen(
      document,
      "input",
      (event) => {
        if (event.target === input()) {
          Studio.services.resultEnhancer?.syncTags();
        }
      },
      true,
    );
    // Paste auto-composition applies ONLY to hashtag-only sequences, never normal text.
    Studio.ctx.listen(
      document,
      "paste",
      (event) => {
        const field = input();
        if (!field || event.target !== field) {
          return;
        }
        const raw = event.clipboardData?.getData("text/plain") || "";
        const tags = QueryEngine.tags(raw, false);
        if (tags.length < 2) {
          return;
        }
        event.preventDefault();
        modify(tags, "add");
      },
      true,
    );
    return Object.freeze({
      current,
      modify,
      flush,
      write: set,
    });
  })();
  Studio.services.nativeQueryTags = nativeQueryTags;
  return nativeQueryTags;
}
