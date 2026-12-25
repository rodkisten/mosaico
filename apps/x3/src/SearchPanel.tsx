import { buildXSearchDestination } from "../../../packages/shared-ui/src/navigation/x-destination";
import { navigateNative } from "./native-navigation";
import { useState } from "react";
import { compileQuery } from "../../../src/userscripts/rodx-studio/search/compiler-core.js";
import { debug } from "./debug";
import { useSearch } from "./use-search";
import { SearchLibrary } from "./SearchLibrary";
import { recordSearch } from "./search-repository";
import { toggleFavorite } from "./search-history";

// ============================================================================
// 🚨 AGENT: EXTRAIR CONFIGURAÇÃO DOS CAMPOS PARA `./search-fields.ts` 🚨
// Motivo: Constante estática que polui o topo do componente e pode ser
// reaproveitada por validação, reset e renderização.
// ============================================================================
const FIELD_GROUPS = [
  {
    title: "Palavras",
    fields: [
      ["all", "Todas as palavras"],
      ["exact", "Frase exata"],
      ["any", "Qualquer palavra"],
      ["none", "Excluir palavras"],
    ],
  },
  {
    title: "Contas e lista",
    fields: [
      ["from", "Autores"],
      ["to", "Destinatários"],
      ["mentions", "Menções"],
      ["listId", "Lista"],
    ],
  },
  {
    title: "Datas e engajamento",
    fields: [
      ["since", "Desde"],
      ["until", "Até"],
      ["minLikes", "Curtidas mínimas"],
      ["maxLikes", "Curtidas máximas"],
      ["minReposts", "Republicações mínimas"],
      ["minReplies", "Respostas mínimas"],
    ],
  },
  {
    title: "Operadores",
    fields: [["extra", "Operadores livres"]],
  },
] as const;

// ============================================================================
// 🚨 AGENT: EXTRAIR HELPER DE NAVEGAÇÃO/DEEPLINK PARA `./search-navigation.ts` 🚨
// Motivo: A lógica de montar URL de busca web vs `twitter://search` é a mesma
// ideia usada no `./timeline.ts`. Centralizar evita divergência de parâmetros.
// ============================================================================
function buildSearchDeepLink(query: string) {
  return buildXSearchDestination(query, true).app;
}

function buildSearchWebUrl(query: string) {
  return (
    "/search?" +
    new URLSearchParams({
      q: query,
      f: "live",
      src: "typed_query",
    })
  );
}

export function SearchPanel() {
  const { state, change, error: storageError, ready } = useSearch();
  const [presetName, setPresetName] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  // ==========================================================================
  // 🚨 AGENT: EXTRAIR AÇÕES DE BUSCA/COMPILAÇÃO PARA `useSearchActions` 🚨
  // Motivo: Mistura compilação de query, persistência de histórico e
  // redirecionamento nativo/web dentro do componente de UI.
  // ==========================================================================
  function updateField(key: string, value: string) {
    void change((old) => ({
      ...old,
      draft: { ...old.draft, [key]: value },
    }));
    setQuery("");
  }

  function compile() {
    try {
      const next = compileQuery(state.draft);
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

  async function navigate(value: string, useDeepLink = false) {
    if (!value) return;

    try {
      const saved = await change((old) => recordSearch(old, value));
      if (!saved) return;

      if (useDeepLink) {
        location.assign(buildSearchDeepLink(value));
      } else {
        await navigateNative(buildSearchWebUrl(value));
      }
    } catch (cause) {
      setError(String(cause));
    }
  }

  function compileAndNavigate(useDeepLink: boolean) {
    const next = compile();
    if (next) void navigate(next, useDeepLink);
  }

  async function handleSavePreset() {
    const name = presetName.trim();
    if (!name) return;

    const ok = await change((old) => ({
      ...old,
      presets: [
        ...old.presets,
        { id: crypto.randomUUID(), name, fields: { ...old.draft } },
      ],
    }));

    if (ok) setPresetName("");
  }

  async function handleCopyQuery() {
    try {
      await navigator.clipboard.writeText(query);
    } catch (cause) {
      debug("search", "error", "clipboard", String(cause));
    }
  }

  if (!ready) {
    return <p>{storageError || "Carregando pesquisas da conta…"}</p>;
  }

  return (
    <div className="x3-panel">
      {storageError && <p role="alert">{storageError}</p>}

      {/* =====================================================================
          🚨 AGENT: EXTRAIR `<SearchFieldGroups />` PARA `./SearchFieldGroups.tsx` 🚨
          Motivo: Bloco puramente apresentacional que repete o grid de inputs.
          ===================================================================== */}
      {FIELD_GROUPS.map(({ title, fields }) => (
        <section key={title} className="x3-card">
          <h3>{title}</h3>
          <div className="x3-field-grid">
            {fields.map(([key, label]) => (
              <label key={key} className="x3-field">
                <span>{label}</span>
                <input
                  aria-label={label}
                  type={key === "since" || key === "until" ? "date" : "text"}
                  value={state.draft[key] ?? ""}
                  onChange={(e) => updateField(key, e.target.value)}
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
        <pre className="x3-notice whitespace-pre-wrap break-all">{query}</pre>
      )}

      <div className="x3-actions">
        <button
          className="native-action x3-button-primary"
          onClick={() => compileAndNavigate(true)}
        >
          Abrir no app do X ↗
        </button>
        <button
          className="native-action"
          onClick={() => compileAndNavigate(false)}
        >
          Pesquisar no navegador
        </button>
      </div>

      {query && (
        <div className="x3-actions">
          <button
            className="native-action"
            onClick={() => void handleCopyQuery()}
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

      {/* =====================================================================
          🚨 AGENT: EXTRAIR `<PresetForm />` PARA `./PresetForm.tsx` 🚨
          Motivo: Estado local `presetName` só serve para este input/botão e
          causa re-render no formulário inteiro a cada tecla digitada.
          ===================================================================== */}
      <input
        aria-label="Nome do preset"
        placeholder="Nome do preset"
        value={presetName}
        onChange={(e) => setPresetName(e.target.value)}
      />
      <button
        className="native-action"
        disabled={!presetName.trim()}
        onClick={() => void handleSavePreset()}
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
