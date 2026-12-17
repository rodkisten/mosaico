import { compileBlockTerm, parseQueryBlocks, parseLocalDirectives, tokenize, type Node, type Group } from "../../../../packages/x-query/src/index.js";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ListPicker, QueryEditor, QueryPreview, useSearchLists } from "../search-query-preview";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";

const defaults = [
  "1174844444815822849",
  "2117352477142192570",
  "2116994232741224502",
];

export const Route = createFileRoute("/search")({
  validateSearch: (raw: Record<string, unknown>) => ({
    input: typeof raw.input === "string" ? raw.input : "",
  }),
  component: SearchStudio,
});

function normalize(input: string) {
  return input.trim().split(/\r?\n/).filter(Boolean).map((line) => {
    if (!/^https?:\/\//i.test(line)) return line.trim();
    const url = new URL(line);
    if (!/^(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com$/i.test(url.hostname)) {
      throw new Error("URL não suportada");
    }
    const list = url.pathname.match(/^\/i\/lists\/(\d+)\/?$/);
    const tweet = url.pathname.match(/^\/(?:[\w]+|i\/web)\/status\/(\d+)\/?$/);
    const user = url.pathname.match(/^\/([a-z0-9_]{1,15})\/?$/i);
    if (list) return "list:" + list[1];
    if (tweet) return "conversation_id:" + tweet[1];
    if (user && !/^(home|search|explore|settings|notifications|messages|i)$/i.test(user[1])) {
      return "from:" + user[1];
    }
    throw new Error("URL do X não suportada");
  }).join(" ");
}

function serialize(node: Node, parent?: Group["op"]): string {
  if (node.kind === "term") {
    const value = node.type === "raw" ? node.value : compileBlockTerm(node);
    return node.type === "raw" && node.not ? "-" + value : value;
  }
  const value = node.children.map((child) => serialize(child, node.op))
    .filter(Boolean).join(node.op === "OR" ? " OR " : " ");
  if (node.not) return "-(" + value + ")";
  return node.op === "OR" && parent === "AND" ? "(" + value + ")" : value;
}

function conjuncts(node: Node): Node[] {
  return node.kind === "group" && node.op === "AND" && !node.not
    ? node.children.flatMap(conjuncts)
    : [node];
}

function parse(query: string): Group {
  if (parseLocalDirectives(query).local.length) {
    throw new Error("Operadores locais exigem o XStudio.");
  }
  return parseQueryBlocks(query);
}

function SearchStudio() {
  const { input } = Route.useSearch();
  const [query, setQuery] = useState(input);
  const [custom, setCustom] = useState("");
  const [extra, setExtra] = useState("");
  const [sort, setSort] = useState("live");
  const [video, setVideo] = useState(true);
  const [replies, setReplies] = useState(false);
  const [reposts, setReposts] = useState(false);
  const [lists, setLists] = useState(defaults.join("\n"));
  const catalog = useSearchLists();
  const [users, setUsers] = useState("");
  const [likes, setLikes] = useState(0);
  const [shares, setShares] = useState(0);
  const [comments, setComments] = useState(0);
  const [since, setSince] = useState("");
  const [until, setUntil] = useState("");
  const [debug, setDebug] = useState(false);
  const [copied, setCopied] = useState(false);
  let result = "";
  let error = "";
  try {
    const ids = lists.split(/[\s,]+/).filter(Boolean);
    if (ids.some((id) => !/^\d+$/.test(id))) throw new Error("ID de lista inválido");
    const handles = users.split(/[\s,]+/).filter(Boolean).map((u) => u.replace(/^@/, ""));
    if (handles.some((u) => !/^[a-z0-9_]{1,15}$/i.test(u))) throw new Error("Usuário inválido");
    const filters = [
      likes ? "min_faves:" + likes : "",
      shares ? "min_retweets:" + shares : "",
      comments ? "min_replies:" + comments : "",
      since ? "since:" + since : "",
      until ? "until:" + until : "",
      replies ? "-filter:replies" : "",
      reposts ? "-filter:retweets" : "",
      extra.trim() ? "(" + extra.trim() + ")" : "",
      video ? "filter:native_video" : "",
      ...ids.map((id) => "-list:" + id),
      ...handles.map((u) => "-from:" + u),
    ].filter(Boolean);
    const content = normalize(query);
    const managed = new Set([...filters, ...defaults.map((id) => "-list:" + id), "filter:native_video"]);
    if (since && until && since >= until) throw new Error("Intervalo de datas inválido");
    const managedKeys = new Set([...managed].flatMap((value) =>
      conjuncts(parse(value)).map((node) => serialize(node, "AND")),
    ));
    const clean = (value: string) => conjuncts(parse(value))
      .map((node) => serialize(node, "AND"))
      .filter((value) => value && !managedKeys.has(value));
    result = [...new Set([
      ...clean(custom),
      ...clean(content),
      ...filters.flatMap((value) => conjuncts(parse(value))
        .map((node) => serialize(node, "AND"))),
    ])].join(" ");
    parse(result);
    if (!content && !custom.trim()) throw new Error("Informe uma pesquisa");
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "Query inválida";
  }
  const encoded = encodeURIComponent(result);
  const web = "https://x.com/search?q=" + encoded + (sort === "live" ? "&f=live" : "");
  const native = "twitter://search?query=" + encoded;

  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 pb-12 pt-6">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium text-orange-500">Mosaico · X</p>
          <h1 className="text-2xl font-semibold tracking-tight">Search Studio</h1>
        </div>
        <Link to="/" search={{ section: "home", platform: "all", q: "" }} className="text-sm text-muted-foreground">Studio</Link>
      </header>
      <Card>
        <CardHeader><CardTitle>Pesquisa</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <label className="block space-y-1">URL ou query
            <QueryEditor lists={catalog.lists} label="URL ou query" value={query} onChange={setQuery} />
          </label>
          <label className="block space-y-1">Query customizada
            <QueryEditor lists={catalog.lists} label="Query customizada" value={custom} onChange={setCustom} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            {["live", "top"].map((value) => (
              <Button key={value} variant={sort === value ? "default" : "outline"} onClick={() => setSort(value)}>
                {value === "live" ? "Mais recentes" : "Relevantes"}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Engajamento</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          {([
            ["Curtidas", likes, setLikes, 1000],
            ["Reposts", shares, setShares, 500],
            ["Respostas", comments, setComments, 100],
          ] as const).map(([label, value, setter, max]) => (
            <div key={label} className="space-y-3">
              <div className="flex justify-between"><span>{label}</span><span className="tabular-nums">{value}</span></div>
              <Slider aria-label={label} value={[value]} max={max} onValueChange={(next) => setter(Array.isArray(next) ? next[0] ?? 0 : next)} />
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <label>Desde<Input type="date" value={since} onChange={(e) => setSince(e.target.value)} /></label>
            <label>Até<Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></label>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Filtros</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {([
            ["Somente vídeos nativos", video, setVideo],
            ["Excluir respostas", replies, setReplies],
            ["Excluir reposts", reposts, setReposts],
            ["Debug", debug, setDebug],
          ] as const).map(([label, value, setter]) => (
            <label key={label} className="flex items-center justify-between">
              {label}<Switch checked={value} onCheckedChange={setter} />
            </label>
          ))}
          <ListPicker catalog={catalog} value={lists.split(/\s+/).filter(Boolean)} onChange={(ids) => setLists(ids.join("\n"))} />
          <label className="block space-y-1">Usuários excluídos
            <Textarea value={users} onChange={(e) => setUsers(e.target.value)} />
          </label>
          <label className="block space-y-1">Outros filtros
            <QueryEditor lists={catalog.lists} label="Outros filtros" value={extra} onChange={setExtra} />
          </label>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Query final</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <QueryPreview query={result} lists={catalog.lists} />
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          {debug && !error && <pre className="overflow-auto text-xs">{JSON.stringify({ tokens: tokenize(result), ast: parse(result) }, null, 2)}</pre>}
          <Button className="w-full" disabled={!!error} onClick={() => { window.location.href = native; }}>Abrir no X</Button>
          <Button className="w-full" variant="outline" disabled={!!error} onClick={() => { window.location.href = web; }}>Pesquisar via web</Button>
          <Button className="w-full" variant="ghost" disabled={!!error} onClick={async () => {
            try { await navigator.clipboard.writeText(result); setCopied(true); } catch { setCopied(false); }
          }}>{copied ? "Copiado" : "Copiar query"}</Button>
        </CardContent>
      </Card>
    </main>
  );
}
