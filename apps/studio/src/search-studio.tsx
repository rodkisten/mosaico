import { useSearchAutosave } from "./use-search-autosave";
import { SearchFilters } from "./search-filters";
import { SearchEngagement } from "./search-engagement";
import { compileSearch, normalize } from "./search-compiler";
import type { useSearchLists } from "./search-list-catalog";
import { useEffect, useState } from "react";
import { readSearchPreferences, restorePreference } from "./search-preferences";
import { QueryEditor } from "./search-query-editor";
import { SearchResultCard } from "./search-result-card";
import { SearchLibrary } from "./search-library";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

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
  const [likes, setLikes] = useState(0);
  const [shares, setShares] = useState(0);
  const [comments, setComments] = useState(
    restorePreference(saved.comments, 0),
  );
  const [since, setSince] = useState("");
  const [until, setUntil] = useState("");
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

  const syncStatus = useSearchAutosave(
    !administrative,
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
      {syncStatus && (
        <p role="status" className="text-xs text-muted-foreground">
          {syncStatus}
        </p>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Pesquisa</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-1">
            URL ou query
            <QueryEditor
              lists={catalog.lists}
              label="URL ou query"
              value={query}
              onChange={setQuery}
            />
          </div>
          <div className="space-y-1">
            Query customizada
            <QueryEditor
              lists={catalog.lists}
              label="Query customizada"
              value={custom}
              onChange={setCustom}
            />
          </div>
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
      <SearchEngagement
        likes={likes}
        shares={shares}
        comments={comments}
        since={since}
        until={until}
        setLikes={setLikes}
        setShares={setShares}
        setComments={setComments}
        setSince={setSince}
        setUntil={setUntil}
      />
      <SearchFilters
        catalog={catalog}
        catalogIds={catalogIds}
        administrative={administrative}
        video={video}
        replies={replies}
        reposts={reposts}
        debug={debug}
        excludeAllLists={excludeAllLists}
        lists={lists}
        users={users}
        extra={extra}
        setVideo={setVideo}
        setReplies={setReplies}
        setReposts={setReposts}
        setDebug={setDebug}
        setExcludeAllLists={setExcludeAllLists}
        setLists={setLists}
        setUsers={setUsers}
        setExtra={setExtra}
      />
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
