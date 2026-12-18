import { createRoot } from "react-dom/client";
import { SearchStudio } from "../src/search-studio";
import { useLocalCatalog } from "../src/search-catalog-transfer";
import "../src/app.css";

const params = new URLSearchParams(window.location.search);
let input = params.get("input") ?? "";
let error = "";
if (params.has("base64")) {
  try {
    const encoded = (params.get("base64") ?? "")
      .replace(/ /g, "+")
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    if (encoded.length > 32768) throw Error("Entrada muito longa");
    input = new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0)),
    );
  } catch {
    error = "Entrada Base64 inválida.";
  }
}
function PublicSearch() {
  const catalog = useLocalCatalog();
  return (
    <>
      <div className="mx-auto flex max-w-xl flex-wrap items-center gap-2 px-4 pt-3 text-xs">
        <label className="cursor-pointer rounded-full border px-3 py-2">
          Importar listas
          <input type="file" accept=".json,application/json" className="sr-only" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) void catalog.importFile(file);
            event.currentTarget.value = "";
          }} />
        </label>
        <span>{catalog.lists.length} listas locais</span>
        {catalog.lists.length > 0 && <button type="button" onClick={catalog.clear}>Limpar</button>}
        {catalog.error && <span role="alert">{catalog.error}</span>}
      </div>
      <SearchStudio input={input} catalog={{ lists: catalog.lists, status: "ready", retry: () => {} }} />
    </>
  );
}

const root = document.getElementById("root");

if (root) {
  createRoot(root).render(
    error ? (
      <main role="alert" className="mx-auto max-w-xl p-6">
        {error}
        <a className="block underline" href="/search">Abrir pesquisa</a>
      </main>
    ) : (
      <PublicSearch />
    ),
  );
}
