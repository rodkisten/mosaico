import { navigateNative } from "./native-navigation";
import { useState } from "react";
import { compileQuery } from "../../../src/userscripts/rodx-studio/search/compiler-core.js";
import { debug } from "./debug";
import { useSearch } from "./use-search";
import { SearchLibrary } from "./SearchLibrary";
import { recordSearch } from "./search-repository";
import { toggleFavorite } from "./search-history";

const fields = [
  ["all", "Todas as palavras"],
  ["exact", "Frase exata"],
  ["any", "Qualquer palavra"],
  ["none", "Excluir palavras"],
  ["from", "Autores"],
  ["to", "Destinatários"],
  ["mentions", "Menções"],
  ["listId", "Lista"],
  ["since", "Desde"],
  ["until", "Até"],
  ["minLikes", "Curtidas mínimas"],
  ["maxLikes", "Curtidas máximas"],
  ["minReposts", "Republicações mínimas"],
  ["minReplies", "Respostas mínimas"],
  ["extra", "Operadores livres"],
] as const;

export function SearchPanel() {
  const { state, change, error: storageError, ready } = useSearch();
  const draft = state.draft;
  const [presetName, setPresetName] = useState("");
  function setDraft(
    update: (old: Record<string, string>) => Record<string, string>,
  ) {
    void change((old) => ({ ...old, draft: update(old.draft) }));
  }
  async function navigate(value: string) {
    if (!value) return;

    try {
      if (await change((old) => recordSearch(old, value))) {
        await navigateNative(
          "/search?" +
            new URLSearchParams({
              q: value,
              f: "live",
              src: "typed_query",
            }),
        );
      }
    } catch (error) {
      setError(String(error));
    }
  }
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  function compile() {
    try {
      const next = compileQuery(draft);
      setQuery(next);
      setError("");
      return next;
    } catch (cause) {
      const message = String(cause);
      setError(message);
      debug("search", "error", "compile", message);
      return "";
    }
  }
  if (!ready) return <p>{storageError || "Carregando pesquisas da conta…"}</p>;
  return (
    <div className="xthree:grid xthree:gap-3 xthree:py-4">
      {storageError && <p role="alert">{storageError}</p>}
      {fields.map(([key, title]) => (
        <div key={key} className="xthree:grid xthree:gap-1">
          <span>{title}</span>
          <input
            className="xthree:rounded-xl xthree:border xthree:border-[#71767b66] xthree:bg-transparent xthree:p-2 xthree:text-inherit"
            aria-label={title}
            type={key === "since" || key === "until" ? "date" : "text"}
            value={draft[key] ?? ""}
            onChange={(e) => {
              setDraft((old) => ({ ...old, [key]: e.target.value }));
              setQuery("");
            }}
          />
        </div>
      ))}
      <button className="native-action" onClick={compile}>
        Gerar consulta
      </button>
      {error && <p role="alert">{error}</p>}
      {query && (
        <pre className="xthree:whitespace-pre-wrap xthree:break-all">
          {query}
        </pre>
      )}
      <button
        className="native-action"
        onClick={() => {
          const next = compile();
          if (next) void navigate(next);
        }}
      >
        Pesquisar no X
      </button>
      {query && (
        <div className="xthree:flex xthree:gap-2">
          <button
            className="native-action"
            onClick={() =>
              void navigator.clipboard
                .writeText(query)
                .catch((e) => debug("search", "error", "clipboard", String(e)))
            }
          >
            Copiar
          </button>
          <button
            className="native-action"
            onClick={() => void change((old) => toggleFavorite(old, query))}
          >
            Favoritar
          </button>
        </div>
      )}
      <input
        aria-label="Nome do preset"
        placeholder="Nome do preset"
        value={presetName}
        onChange={(e) => setPresetName(e.target.value)}
      />
      <button
        className="native-action"
        disabled={!presetName.trim()}
        onClick={() => {
          const name = presetName.trim();
          if (name)
            void change((old) => ({
              ...old,
              presets: [
                ...old.presets,
                { id: crypto.randomUUID(), name, fields: { ...old.draft } },
              ],
            })).then((ok) => {
              if (ok) setPresetName("");
            });
        }}
      >
        Salvar preset
      </button>
      <SearchLibrary
        state={state}
        onQuery={(q) => void navigate(q)}
        onPreset={(fields) => void change((old) => ({ ...old, draft: fields }))}
        onRemove={(q) =>
          void change((old) => ({
            ...old,
            history: old.history.filter((e) => e.query !== q),
          }))
        }
        onFavorite={(q) => void change((old) => toggleFavorite(old, q))}
      />
    </div>
  );
}
