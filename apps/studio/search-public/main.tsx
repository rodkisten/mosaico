import { createRoot } from "react-dom/client";
import { SearchStudio } from "../src/search-studio";
import "../src/app.css";

const input = new URLSearchParams(window.location.search).get("input") ?? "";
const root = document.getElementById("root");

if (root) {
  createRoot(root).render(
    <SearchStudio
      input={input}
      catalog={{ lists: [], status: "ready", retry: () => {} }}
    />,
  );
}
