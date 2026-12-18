import { createFileRoute } from "@tanstack/react-router";
import { defaults } from "../search-defaults";
import { SearchStudio } from "../search-studio";
import { useSearchLists } from "../search-list-catalog";

export const Route = createFileRoute("/search")({
  validateSearch: (raw: Record<string, unknown>) => ({
    input: typeof raw.input === "string" ? raw.input : "",
  }),
  component: AdministrativeSearch,
});

function AdministrativeSearch() {
  const { input } = Route.useSearch();
  const catalog = useSearchLists();
  return (
    <SearchStudio
      key={input}
      input={input}
      catalog={catalog}
      defaultLists={defaults}
      administrative
    />
  );
}
