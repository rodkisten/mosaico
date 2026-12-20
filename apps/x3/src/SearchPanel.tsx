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
    <div className="x3-panel">
      {storageError && <p role="alert">{storageError}</p>}
      {(
        [
          ["Palavras", fields.slice(0, 4)],
          ["Contas e lista", fields.slice(4, 8)],
          ["Datas e engajamento", fields.slice(8, 14)],
          ["Operadores", fields.slice(14)],
        ] as const
      ).map(([title, group]) => (
        <section key={title} className="x3-card">
          <h3>{title}</h3>
          <div className="x3-field-grid">
            {group.map(([key, title]) => (
              <label key={key} className="x3-field">
                <span>{title}</span>
                <input
                  aria-label={title}
                  type={key === "since" || key === "until" ? "date" : "text"}
                  value={draft[key] ?? ""}
                  onChange={(e) => {
                    setDraft((old) => ({ ...old, [key]: e.target.value }));
                    setQuery("");
                  }}
                />
              </label>
            ))}
          </div>
        </section>
      ))}
      <button className="native-action" onClick={compile}>
        Gerar consulta
      </button>
      {error && <p role="alert">{error}</p>}
      {query && (
        <pre className="x3-notice xthree:whitespace-pre-wrap xthree:break-all">
          {query}
        </pre>
      )}
      <button
        className="native-action x3-button-primary"
        onClick={() => {
          const next = compile();
          if (next) void navigate(next);
        }}
      >
        Pesquisar no X
      </button>
      {query && (
        <div className="x3-actions">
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
