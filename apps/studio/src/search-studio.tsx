import { tokenize } from "../../../packages/x-query/src/index.js";
import { compileSearch, parse } from "./search-compiler";
import type { useSearchLists } from "./search-list-catalog";
import { useState } from "react";
import { ListPicker } from "./search-list-picker";
import { QueryEditor } from "./search-query-editor";
import { QueryPreview } from "./search-query-result";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";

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
  const [query, setQuery] = useState(input);
  const [custom, setCustom] = useState("");
  const [extra, setExtra] = useState("");
  const [sort, setSort] = useState("live");
  const [video, setVideo] = useState(true);
  const [replies, setReplies] = useState(false);
  const [reposts, setReposts] = useState(false);
  const [lists, setLists] = useState(defaultLists.join("\n"));
  const [users, setUsers] = useState("");
  const [likes, setLikes] = useState(0);
  const [shares, setShares] = useState(0);
  const [comments, setComments] = useState(0);
  const [since, setSince] = useState("");
  const [until, setUntil] = useState("");
  const [debug, setDebug] = useState(false);
  const [copied, setCopied] = useState(false);
  const { result, error } = compileSearch({
    managedListIds: defaultLists,
    query,
    custom,
    extra,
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
  });
  const encoded = encodeURIComponent(result);
  const web =
    "https://x.com/search?q=" + encoded + (sort === "live" ? "&f=live" : "");
  const native = "twitter://search?query=" + encoded;

  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 pb-12 pt-6">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-orange-500">Mosaico · X</p>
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
                value={lists}
                onChange={(e) => setLists(e.target.value)}
              />
            </label>
          )}
          <label className="block space-y-1">
            Usuários excluídos
            <Textarea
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
      <Card>
        <CardHeader>
          <CardTitle>Query final</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <QueryPreview query={result} lists={catalog.lists} />
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
          {debug && !error && (
            <pre className="overflow-auto text-xs">
              {JSON.stringify(
                { tokens: tokenize(result), ast: parse(result) },
                null,
                2,
              )}
            </pre>
          )}
          <Button
            className="w-full"
            disabled={!!error}
            onClick={() => {
              window.location.href = native;
            }}
          >
            Abrir no X
          </Button>
          <Button
            className="w-full"
            variant="outline"
            disabled={!!error}
            onClick={() => {
              window.location.href = web;
            }}
          >
            Pesquisar via web
          </Button>
          <Button
            className="w-full"
            variant="ghost"
            disabled={!!error}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(result);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? "Copiado" : "Copiar query"}
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
