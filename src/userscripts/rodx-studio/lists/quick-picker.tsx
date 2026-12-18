import { componentClasses } from "@/userscripts/rodx-studio/lists/client.js";
import { classNames } from "@/userscripts/rodx-studio/ui/primitives.js";
const cx = (value: string) => classNames(componentClasses, value);
import { mountView } from "@/userscripts/rodx-studio/ui/runtime.tsx";
import { RUNTIME_LIMITS } from "@/config/runtime.js";
import { RODX_SELECTORS } from "@/selectors.js";
import { useRuntime } from "@/userscripts/rodx-studio/core/runtime.js";
import {
  cleanHandle,
  displayListName,
  esc,
  listUsage,
  normalize,
  orderedQuickLists,
  qs,
  refresh,
  render,
  settings,
  state,
  usageStat,
  validHandle,
} from "@/userscripts/rodx-studio/lists/render.tsx";
import { host, shadow, style } from "@/userscripts/rodx-studio/lists/client.js";

export function initializeRodX_lists_78() {
  shadow.appendChild(style);
}

export let shell;

export function initializeListsShell() {
  shell = document.createElement("div");
}

export function initializeRodX_lists_80() {
  mountView(shell, () => (
    <>
      <button
        type={"button"}
        className={cx("fab")}
        id={"xls-fab"}
        aria-label={"Abrir X Lists Studio"}
      >
        {"☷ Lists"}
      </button>
      {"\n    "}
      <div className={cx("overlay")} id={"xls-overlay"}>
        <section
          className={cx("panel")}
          role={"dialog"}
          aria-label={"X Lists Studio"}
        >
          {"\n      "}
          <div className={cx("top")}>
            <div className={cx("brand")}>
              <strong>{"▰ X LISTS STUDIO"}</strong>
              <small>{"Gerencie, filtre, copie e restaure"}</small>
            </div>
            {"\n        "}
            <button
              className={cx("btn ghost")}
              data-action={"close"}
              aria-label={"Fechar painel"}
            >
              {"✕"}
            </button>
          </div>
          {"\n      "}
          <nav className={cx("tabs")} id={"xls-tabs"}></nav>
          {"\n      "}
          <div className={cx("body")} id={"xls-body"}></div>
          {"\n      "}
          <div className={cx("footer")} id={"xls-footer"}>
            {"Armazenamento local · sem API paga"}
          </div>
          {"\n    "}
        </section>
      </div>
    </>
  ));
}

export function initializeRodX_lists_81() {
  shadow.appendChild(shell);
}

export let quickRoot;

export function initializeListsQuickRoot() {
  quickRoot = document.createElement("div");
}

export function initializeRodX_lists_83() {
  mountView(quickRoot, () => (
    <>
      <div className={cx("quick-backdrop")} id={"xls-quick-backdrop"}></div>
      {"\n    "}
      <section
        className={cx("quick-picker")}
        id={"xls-quick-picker"}
        role={"dialog"}
        aria-label={"Adicionar usuário a uma lista"}
      >
        {"\n      "}
        <div className={cx("quick-head")}>
          <div>
            <strong id={"xls-quick-title"}>{"Escolher lista"}</strong>
            {"\n        "}
            <div className={cx("small")} id={"xls-quick-subtitle"}>
              {"Toque na lista para colocar na fila"}
            </div>
          </div>
          {"\n        "}
          <button
            className={cx("btn mini ghost")}
            id={"xls-quick-close"}
            type={"button"}
            aria-label={"Fechar"}
          >
            {"✕"}
          </button>
        </div>
        {"\n      "}
        <div className={cx("rx-quick-picker-search-field")}>
          <input
            id={"xls-quick-search"}
            className={cx("quick-search")}
            type={"search"}
            placeholder={"Buscar listas"}
            autoComplete={"off"}
            aria-label={"Buscar lista"}
          />
        </div>
        {"\n      "}
        <div className={cx("quick-flags")}>
          <label>
            <input type={"checkbox"} id={"xls-quick-follow"} />
            {" Seguir"}
          </label>
          {"\n        "}
          <label>
            <input type={"checkbox"} id={"xls-quick-reposts"} />
            {" Desativar reposts"}
          </label>
        </div>
        {"\n      "}
        <div className={cx("quick-options")} id={"xls-quick-options"}></div>
        {"\n      "}
        <div className={cx("quick-status")} id={"xls-quick-status"}></div>
        {"\n    "}
      </section>
      <div
        className={cx("quick-toast")}
        id={"xls-quick-toast"}
        role={"status"}
        aria-live={"polite"}
      ></div>
    </>
  ));
}

export function initializeRodX_lists_84() {
  shadow.appendChild(quickRoot);
}

export let overlay;

export function initializeListsOverlay() {
  overlay = qs(RODX_SELECTORS.listsOverlay, shadow);
}

export let body;

export function initializeListsBody() {
  body = qs(RODX_SELECTORS.listsBody, shadow);
}

export let tabArea;

export function initializeListsTabArea() {
  tabArea = qs(RODX_SELECTORS.listsTabs, shadow);
}

export function initializeRodX_lists_88() {
  qs(RODX_SELECTORS.listsFloatingButton, shadow).remove();
}

export function initializeRodX_lists_89() {
  qs(RODX_SELECTORS.listsOverlay, shadow).addEventListener("click", (event) => {
    if (event.target === overlay) {
      toggle(false);
    }
  });
}

export function toggle(open) {
  if (open) {
    useRuntime().services.deck?.close();
  }
  state.visible = open;
  overlay.classList.toggle("open", open);
  if (open) {
    useRuntime().menu.panel("lists", "Listas e membros", host, () => {
      state.visible = false;
      overlay.classList.remove("open");
    });
    refresh();
  } else {
    useRuntime().menu.close("lists");
  }
}

export function notice(message, type = "") {
  state.message = message;
  state.messageType = type;
  if (state.visible) {
    render();
  }
}

export let noteHTML;

export function initializeListsNoteHTML() {
  noteHTML = () =>
    state.message ? (
      <>
        <div className={cx(["notice ", state.messageType].join(""))}>
          {state.message}
        </div>
      </>
    ) : (
      ""
    );
}

export let optionsHTML;

export function initializeListsOptionsHTML() {
  optionsHTML = (value, options) =>
    options.map(([id, label]) => (
      <>
        <option
          value={id}
          selected={(id === value ? "selected" : "") === "selected"}
        >
          {label}
        </option>
      </>
    ));
}

export let listOptions;

export function initializeListsListOptions() {
  listOptions = (selected = "", ignore = "") =>
    optionsHTML(
      selected,
      state.lists
        .filter((x) => x.id !== ignore)
        .map((x) => [x.id, displayListName(x)]),
    );
}

export let currentList;

export function initializeListsCurrentList() {
  currentList = () => state.lists.find((l) => l.id === state.listId);
}

export let memberCount;

export function initializeListsMemberCount() {
  memberCount = () => state.members.length;
}

export let quickOrder;

export function initializeListsQuickOrder() {
  quickOrder = [];
}

export let quickUser;

export function initializeListsQuickUser() {
  quickUser = null;
}

export let quickAnchor;

export function initializeListsQuickAnchor() {
  quickAnchor = null;
}

export let quickSearchValue;

export function initializeListsQuickSearchValue() {
  quickSearchValue = "";
}

export let quickToastTimer;

export function initializeListsQuickToastTimer() {
  quickToastTimer = null;
}

export let quickBackdrop;

export function initializeListsQuickBackdrop() {
  quickBackdrop = qs(RODX_SELECTORS.quickPickerBackdrop, shadow);
}

export let quickPicker;

export function initializeListsQuickPicker() {
  quickPicker = qs(RODX_SELECTORS.quickPicker, shadow);
}

export let quickSearch;

export function initializeListsQuickSearch() {
  quickSearch = qs(RODX_SELECTORS.quickPickerSearch, shadow);
}

export let quickOptions;

export function initializeListsQuickOptions() {
  quickOptions = qs(RODX_SELECTORS.quickPickerOptions, shadow);
}

export function quickToast(message) {
  const el = qs(RODX_SELECTORS.quickPickerToast, shadow);
  if (!el) {
    return;
  }
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(quickToastTimer);
  quickToastTimer = setTimeout(
    () => el.classList.remove("show"),
    RUNTIME_LIMITS.listsQuickPicker.quickToastDelayMs,
  );
}

export function closeQuickPicker() {
  quickUser = null;
  quickOrder = [];
  quickAnchor = null;
  quickPicker.classList.remove("open");
  quickBackdrop.classList.remove("open");
}

export function positionQuickPicker() {
  if (!quickAnchor || !quickUser || !quickPicker.classList.contains("open")) {
    return;
  }
  if (window.matchMedia("(max-width:600px)").matches) {
    return;
  }
  const rect = quickAnchor.getBoundingClientRect();
  const viewport = window.visualViewport;
  const width = Math.min(350, window.innerWidth - 16);
  let left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
  const height = Math.min(500, Math.round(window.innerHeight * 0.65));
  let top = rect.bottom + 6;
  if (top + height > window.innerHeight - 8) {
    top = Math.max(8, rect.top - height - 6);
  }
  quickPicker.style.setProperty("left", `${left}px`, "important");
  quickPicker.style.setProperty("top", `${top}px`, "important");
  if (viewport && viewport.scale !== 1) {
    quickPicker.style.setProperty("top", `${Math.max(8, top)}px`, "important");
  }
}

export function renderQuickOptions() {
  if (!quickUser) {
    return;
  }
  const term = normalize(quickSearchValue);
  const byId = new Map<any, any>(
    state.lists.map((row) => [String(row.id), row]),
  );
  const known = new Set(quickOrder);
  const stable = [
    ...quickOrder.map((id) => byId.get(id)).filter(Boolean),
    ...orderedQuickLists().filter((row) => !known.has(String(row.id))),
  ];
  const lists = stable.filter(
    (l) =>
      normalize(displayListName(l)).includes(term) ||
      String(l.id).includes(term),
  );
  mountView(
    quickOptions,
    () =>
      lists.map((l, i) => {
        const last = l.id === listUsage.lastId;
        const stat = usageStat(l.id);
        const frequent = stat.count > 1 && !last;
        const already = quickUser.sourceId && l.id === quickUser.sourceId;
        return (
          <>
            <button
              className={cx("quick-option")}
              type={"button"}
              data-quick-list-id={l.id}
              disabled={(already ? "disabled" : "") === "disabled"}
            >
              {"\n        "}
              <span className={cx("rx-quick-picker-list-icon")}>
                {last ? "★" : frequent ? "◷" : "☷"}
              </span>
              {"\n        "}
              <span className={cx("copy")}>
                {displayListName(l)}
                <small>
                  {last
                    ? "Última lista usada"
                    : frequent
                      ? `Usada ${Number(stat.count)} vezes`
                      : `Lista #${l.id}`}
                </small>
              </span>
              {"\n        "}
              <span className={cx("checkmark")}>
                {already ? "Origem" : "Adicionar"}
              </span>
            </button>
          </>
        );
      }) || (
        <>
          <div className={cx("rx-quick-picker-empty-state")}>
            {term
              ? "Nenhuma lista corresponde à busca."
              : "Nenhuma lista salva. Abra a aba Listas e sincronize suas listas."}
          </div>
        </>
      ),
  );
  qs(RODX_SELECTORS.quickPickerStatus, shadow).textContent =
    `${state.lists.length} listas locais · Adição imediata · ${state.bridgeStatus}`;
}

export function refreshQuickPickerIfOpen() {
  if (
    quickUser &&
    quickPicker.classList.contains("open") &&
    !quickSearchValue
  ) {
    renderQuickOptions();
  }
}

export async function openQuickPicker(user, anchor) {
  if (!user?.username || !validHandle(user.username)) {
    return;
  }
  if (!state.lists.length) {
    await refresh();
  }
  quickUser = {
    username: cleanHandle(user.username),
    name: user.name || "",
    userId: user.userId || "",
    sourceId: user.sourceId || "",
  };
  quickAnchor = anchor;
  quickOrder = orderedQuickLists().map((row) => String(row.id));
  quickSearchValue = "";
  quickSearch.value = "";
  qs(RODX_SELECTORS.quickPickerTitle, shadow).textContent =
    `@${quickUser.username}`;
  qs(RODX_SELECTORS.quickPickerSubtitle, shadow).textContent =
    "Adição individual imediata, confirmada pelo X";
  qs(RODX_SELECTORS.quickPickerFollow, shadow).checked = Boolean(
    settings.quickAddFollow,
  );
  qs(RODX_SELECTORS.quickPickerReposts, shadow).checked = Boolean(
    settings.quickAddDisableReposts,
  );
  quickBackdrop.classList.add("open");
  quickPicker.classList.add("open");
  renderQuickOptions();
  positionQuickPicker();
}

export function initializeRodX_lists_112() {
  quickBackdrop.addEventListener("click", closeQuickPicker);
}

export function initializeRodX_lists_113() {
  qs(RODX_SELECTORS.quickPickerClose, shadow).addEventListener(
    "click",
    closeQuickPicker,
  );
}

export function initializeRodX_lists_114() {
  quickSearch.addEventListener("input", () => {
    quickSearchValue = quickSearch.value;
    renderQuickOptions();
  });
}
