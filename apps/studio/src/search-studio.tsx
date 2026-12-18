import { compileSearch, normalize } from "./search-compiler";
import type { useSearchLists } from "./search-list-catalog";
import { useEffect, useState } from "react";
import { readSearchPreferences, restorePreference } from "./search-preferences";
import { ListPicker } from "./search-list-picker";
import { QueryEditor } from "./search-query-editor";
import { SearchResultCard } from "./search-result-card";
import { SearchLibrary } from "./search-library";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";

function normalizeInitialQuery(input: string) {
  try {
    return normalize(input);
  } catch {
    return input;
  }
}

export function SearchStudio({
  input,
  catalog,
  administrative = false,
  defaultLists = [],
}: {
  input: string;
  catalog: ReturnType<typeof useSearchLists>;
  administrative?: boolean;
  defaultLists?: string[];
}) {
  const storageKey = administrative
    ? "mosaico.search.admin.v1"
    : "mosaico.search.public.v1";
  const [saved] = useState(() => readSearchPreferences(storageKey));
  const initialQuery = input.trim() || restorePreference(saved.query, "");
  const [query, setQuery] = useState(normalizeInitialQuery(initialQuery));
  const [custom, setCustom] = useState(restorePreference(saved.custom, ""));
  const [extra, setExtra] = useState(restorePreference(saved.extra, ""));
  const [sort, setSort] = useState(restorePreference(saved.sort, "live"));
  const [video, setVideo] = useState(restorePreference(saved.video, true));
  const [replies, setReplies] = useState(
    restorePreference(saved.replies, false),
  );
  const [reposts, setReposts] = useState(
    restorePreference(saved.reposts, false),
  );
  const [lists, setLists] = useState(
    restorePreference(saved.lists, defaultLists.join("\n")),
  );
  const [excludeAllLists, setExcludeAllLists] = useState(
    restorePreference(saved.excludeAllLists, false),
  );
  const catalogIds = [
    ...new Set(
      catalog.lists
        .map((list) => list.id)
        .filter((id) => /^\d{1,25}$/.test(id)),
    ),
  ];
  const effectiveLists = excludeAllLists
    ? [...new Set([...lists.split(/\s+/).filter(Boolean), ...catalogIds])].join(
        "\n",
      )
    : lists;
  const [users, setUsers] = useState(restorePreference(saved.users, ""));
  const [likes, setLikes] = useState(restorePreference(saved.likes, 0));
  const [shares, setShares] = useState(restorePreference(saved.shares, 0));
  const [comments, setComments] = useState(
    restorePreference(saved.comments, 0),
  );
  const [since, setSince] = useState(restorePreference(saved.since, ""));
  const [until, setUntil] = useState(restorePreference(saved.until, ""));
  const [debug, setDebug] = useState(restorePreference(saved.debug, false));

  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          query,
          custom,
          extra,
          sort,
          video,
          replies,
          reposts,
          lists,
          users,
          likes,
          shares,
          comments,
          since,
          until,
          debug,
          excludeAllLists,
        }),
      );
    } catch {
      // Storage can be unavailable in private browsing.
    }
  }, [
    storageKey,
    query,
    custom,
    extra,
    sort,
    video,
    replies,
    reposts,
    lists,
    users,
    likes,
    shares,
    comments,
    since,
    until,
    debug,
    excludeAllLists,
  ]);

  const { result, error } = compileSearch({
    managedListIds: defaultLists,
    query,
    custom,
    extra,
    video,
    replies,
    reposts,
    lists: effectiveLists,
    users,
    likes,
    shares,
    comments,
    since,
    until,
  });
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 text-[13px] [&_label]:text-[13px] [&_button]:text-[13px] [&_input]:text-[13px] [&_textarea]:text-[13px] [&_select]:text-[13px] pb-[calc(7rem+env(safe-area-inset-bottom))] pt-6">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            Mosaico · X
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">
            Search Studio
          </h1>
        </div>
        {administrative && (
          <a href="/" className="text-sm text-muted-foreground">
            Studio
          </a>
        )}
      </header>
      {!administrative && (
        <SearchLibrary
          query={query}
          result={error ? "" : result}
          onLoad={setQuery}
        />
      )}
      <Card>
        <CardHeader>
          <CardTitle>Pesquisa</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <label className="block space-y-1">
            URL ou query
            <QueryEditor
              lists={catalog.lists}
              label="URL ou query"
              value={query}
              onChange={setQuery}
            />
          </label>
          <label className="block space-y-1">
            Query customizada
            <QueryEditor
              lists={catalog.lists}
              label="Query customizada"
              value={custom}
              onChange={setCustom}
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            {["live", "top"].map((value) => (
              <Button
                key={value}
                variant={sort === value ? "default" : "outline"}
                onClick={() => setSort(value)}
              >
                {value === "live" ? "Mais recentes" : "Relevantes"}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Engajamento</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {(
            [
              ["Curtidas", likes, setLikes, 1000],
              ["Reposts", shares, setShares, 500],
              ["Respostas", comments, setComments, 100],
            ] as const
          ).map(([label, value, setter, max]) => (
            <div key={label} className="space-y-3">
              <div className="flex justify-between">
                <span>{label}</span>
                <span className="tabular-nums">{value}</span>
              </div>
              <Slider
                aria-label={label}
                value={[value]}
                max={max}
                onValueChange={(next) =>
                  setter(Array.isArray(next) ? (next[0] ?? 0) : next)
                }
              />
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <label>
              Desde
              <Input
                type="date"
                value={since}
                onChange={(e) => setSince(e.target.value)}
              />
            </label>
            <label>
              Até
              <Input
                type="date"
                value={until}
                onChange={(e) => setUntil(e.target.value)}
              />
            </label>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Filtros</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {(
            [
              ["Somente vídeos nativos", video, setVideo],
              ["Excluir respostas", replies, setReplies],
              ["Excluir reposts", reposts, setReposts],
              ["Debug", debug, setDebug],
            ] as const
          ).map(([label, value, setter]) => (
            <label key={label} className="flex items-center justify-between">
              {label}
              <Switch checked={value} onCheckedChange={setter} />
            </label>
          ))}
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/30 p-3">
            <input
              type="checkbox"
              checked={excludeAllLists}
              onChange={(event) => setExcludeAllLists(event.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-foreground"
            />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">
                Excluir de todas as minhas listas
              </span>
              <span className="block text-xs text-muted-foreground">
                {catalogIds.length
                  ? catalogIds.length + " listas do catálogo · -list:ID"
                  : "Sincronize o catálogo para carregar suas listas."}
              </span>
            </span>
          </label>
          {administrative ? (
            <ListPicker
              catalog={catalog}
              value={lists.split(/\s+/).filter(Boolean)}
              onChange={(ids) => setLists(ids.join("\n"))}
            />
          ) : (
            <label className="block space-y-1">
              IDs de listas excluídas
              <Textarea
                className="field-sizing-content min-h-10 resize-none !text-base"
                value={lists}
                onChange={(e) => setLists(e.target.value)}
              />
            </label>
          )}
          <label className="block space-y-1">
            Usuários excluídos
            <Textarea
              className="field-sizing-content min-h-10 resize-none !text-base"
              value={users}
              onChange={(e) => setUsers(e.target.value)}
            />
          </label>
          <label className="block space-y-1">
            Outros filtros
            <QueryEditor
              lists={catalog.lists}
              label="Outros filtros"
              value={extra}
              onChange={setExtra}
            />
          </label>
        </CardContent>
      </Card>
      <SearchResultCard
        result={result}
        error={
          excludeAllLists && !catalogIds.length
            ? "Sincronize suas listas antes de pesquisar."
            : error
        }
        debug={debug}
        sort={sort}
        catalog={catalog}
      />
    </main>
  );
}
