import { ListAvatar } from "./search-list-avatar";
import { useRef, useState } from "react";
import type { List } from "./search-list-catalog";
import { tokenize } from "../../../packages/x-query/src/index.js";

export function QueryEditor({
  value,
  onChange,
  label,
  lists = [],
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  lists?: List[];
}) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);
  const match = /(?:^|[\s(])(-?list:)([^\s()]*)$/i.exec(value.slice(0, caret));
  const suggestions =
    match && !dismissed
      ? lists
          .filter((l) =>
            (l.name + " " + l.id)
              .toLowerCase()
              .includes(match[2].toLowerCase()),
          )
          .slice(0, 8)
      : [];
  function insert(id: string) {
    if (!match) return;
    const start = caret - match[1].length - match[2].length;
    const end =
      caret + (value.slice(caret).match(/^[^\s()]*/)?.[0].length ?? 0);
    const term = match[1] + id + " ";
    onChange(value.slice(0, start) + term + value.slice(end));
    setDismissed(true);
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(
        start + term.length,
        start + term.length,
      );
      setCaret(start + term.length);
    });
  }
  const [scroll, setScroll] = useState({ top: 0, left: 0 });
  let tokens: ReturnType<typeof tokenize> = [];
  try {
    tokens = tokenize(value);
  } catch {
    /* Preserve invalid input. */
  }
  const cursor = tokens.at(-1)?.end ?? 0;
  const parts = tokens.map((token, index) => {
    const gap = value.slice(tokens[index - 1]?.end ?? 0, token.start);
    const color = token.value.startsWith("-")
      ? "text-rose-400"
      : /^(AND|OR|NOT)$/i.test(token.value)
        ? "text-violet-400"
        : token.value.startsWith("#")
          ? "text-sky-400"
          : token.value.startsWith('"')
            ? "text-emerald-400"
            : /:/.test(token.value)
              ? "text-orange-400"
              : "";
    return (
      <span key={token.start}>
        {gap}
        <span className={color}>{token.value}</span>
      </span>
    );
  });
  const typography =
    "box-border w-full whitespace-pre-wrap break-words p-3 font-mono text-[13px] leading-[19px]";
  return (
    <div className="space-y-1">
      <div className="relative h-28 overflow-hidden rounded-xl border bg-background focus-within:ring-2 focus-within:ring-ring">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div
            className={typography}
            style={{
              transform: `translate(${-scroll.left}px, ${-scroll.top}px)`,
            }}
          >
            {parts}
            {value.slice(cursor)}
            {"\n"}
          </div>
        </div>
        <textarea
          ref={editor}
          aria-label={label}
          value={value}
          onChange={(e) => {
            setCaret(e.target.selectionStart);
            setDismissed(false);
            setActive(0);
            onChange(e.target.value);
          }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setDismissed(true);
            if (e.nativeEvent.isComposing || !suggestions.length) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const delta = e.key === "ArrowDown" ? 1 : -1;
              setActive(
                (n) => (n + delta + suggestions.length) % suggestions.length,
              );
            } else if (e.key === "Enter" || e.key === "Tab") {
              if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
              e.preventDefault();
              insert(suggestions[active % suggestions.length].id);
            }
          }}
          onScroll={(e) =>
            setScroll({
              top: e.currentTarget.scrollTop,
              left: e.currentTarget.scrollLeft,
            })
          }
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          className={
            typography +
            " relative h-full resize-none bg-transparent text-transparent caret-foreground outline-none selection:bg-orange-500/30"
          }
        />
      </div>
      {tokens.some((token) => /^-?list:\d+$/.test(token.value)) && (
        <div className="flex flex-wrap gap-1 rounded-lg border p-2">
          {tokens.map((token) => {
            const match = /^(-?)list:(\d+)$/.exec(token.value);
            if (!match)
              return (
                <span key={token.start} className="px-1 text-xs">
                  {token.value}
                </span>
              );
            const current = lists.find((list) => list.id === match[2]);
            return (
              <span
                key={token.start}
                className="inline-flex items-center rounded-md border bg-muted text-xs"
              >
                <button
                  type="button"
                  title="Alternar inclusão ou exclusão"
                  className="px-2 py-1"
                  onClick={() =>
                    onChange(
                      value.slice(0, token.start) +
                        (match[1] ? "" : "-") +
                        "list:" +
                        match[2] +
                        value.slice(token.end),
                    )
                  }
                >
                  {match[1] ? "−" : "+"}
                </button>
                <ListAvatar list={current} />
                <select
                  aria-label="Substituir lista"
                  className="max-w-40 bg-transparent py-1"
                  value={match[2]}
                  onChange={(event) =>
                    onChange(
                      value.slice(0, token.start) +
                        match[1] +
                        "list:" +
                        event.target.value +
                        value.slice(token.end),
                    )
                  }
                >
                  {!current && (
                    <option value={match[2]}>Lista não identificada</option>
                  )}
                  {lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.name}
                    </option>
                  ))}
                </select>
              </span>
            );
          })}
        </div>
      )}
      {suggestions.length > 0 && (
        <div className="rounded-xl border bg-popover p-2 shadow-md">
          <p className="px-2 py-1 text-xs text-muted-foreground">
            {match?.[1].startsWith("-") ? "Excluir lista" : "Incluir lista"}
          </p>
          {suggestions.map((list, index) => (
            <button
              key={list.id}
              type="button"
              className={
                "flex w-full items-center justify-between rounded-lg p-2 text-left hover:bg-muted " +
                (index === active % suggestions.length
                  ? "bg-muted ring-1 ring-orange-500"
                  : "")
              }
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => insert(list.id)}
            >
              <span className="flex items-center gap-2">
                <ListAvatar list={list} />
                {list.name}
              </span>
              <span className="text-xs text-muted-foreground">
                {list.member_count}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
