import { createRoot } from "react-dom/client";
import { SearchStudio } from "../src/search-studio";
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
const root = document.getElementById("root");

if (root) {
  createRoot(root).render(
    error ? (
      <main role="alert" className="mx-auto max-w-xl p-6">
        {error}
        <a className="block underline" href="/search">Abrir pesquisa</a>
      </main>
    ) : (
      <SearchStudio
        input={input}
        catalog={{ lists: [], status: "ready", retry: () => {} }}
      />
    ),
  );
}
