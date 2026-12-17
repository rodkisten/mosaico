import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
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

type Node = { kind: "term"; value: string } | {
  kind: "and" | "or";
  children: Node[];
};

function terms(query: string) {
  const pattern = /(?:[^\s()"]+|"(?:\\.|[^"\\])*")+|[()]/g;
  const tokens: string[] = [];
  let cursor = 0;
  for (const match of query.matchAll(pattern)) {
    if (query.slice(cursor, match.index).trim()) {
      throw new Error("Expressão inválida");
    }
    tokens.push(match[0]);
    cursor = match.index + match[0].length;
  }
  if (query.slice(cursor).trim()) throw new Error("Expressão incompleta");
  return tokens;
}

function combine(kind: "and" | "or", children: Node[]): Node {
  const flat = children.flatMap((node) =>
    node.kind === kind ? node.children : [node],
  );
  const unique = [...new Map(flat.map((node) => [serialize(node), node])).values()];
  return unique.length === 1 ? unique[0] : { kind, children: unique };
}

function serialize(node: Node, parent?: Node["kind"]): string {
  if (node.kind === "term") return node.value;
  const value = node.children.map((child) => serialize(child, node.kind))
    .join(node.kind === "or" ? " OR " : " ");
  return node.kind === "or" && parent === "and" ? "(" + value + ")" : value;
}

function parse(query: string): Node {
  const tokens = terms(query);
  let index = 0;
  function atom(): Node {
    const token = tokens[index++];
    if (token === "(") {
      const node = expression();
      if (tokens[index++] !== ")") throw new Error("Parênteses inválidos");
      return node;
    }
    if (!token || /^(AND|OR|\))$/.test(token)) {
      throw new Error("Expressão incompleta");
    }
    if (/^-?(?:list|conversation_id|min_faves|min_retweets|min_replies):/.test(token) &&
        !/^-?\w+:\d+$/.test(token)) throw new Error("Operador numérico inválido");
    return { kind: "term", value: token };
  }
  function conjunction(): Node {
    const children = [atom()];
    while (index < tokens.length && !["OR", ")"].includes(tokens[index])) {
      if (tokens[index] === "AND") index++;
      children.push(atom());
    }
    return combine("and", children);
  }
  function expression(): Node {
    const children = [conjunction()];
    while (tokens[index] === "OR") {
      index++;
      children.push(conjunction());
    }
    return combine("or", children);
  }
  if (!tokens.length) return { kind: "and", children: [] };
  const node = expression();
  if (index !== tokens.length) throw new Error("Expressão inválida");
  return node;
}

function stripManaged(node: Node, managed: Set<string>): Node {
  const children = node.kind === "and" ? node.children : [node];
  return combine("and", children.filter((child) => !managed.has(serialize(child))));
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
    const clean = (value: string) => stripManaged(parse(value), managed);
    const customNode = clean(custom);
    const contentNode = clean(content);
    result = serialize(combine("and", [
      customNode,
      contentNode,
      ...filters.map(parse),
    ]));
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
        <Link to="/" className="text-sm text-muted-foreground">Studio</Link>
      </header>
      <Card>
        <CardHeader><CardTitle>Pesquisa</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <label className="block space-y-1">URL ou query
            <Textarea value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <label className="block space-y-1">Query customizada
            <Textarea value={custom} onChange={(e) => setCustom(e.target.value)} />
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
          <label className="block space-y-1">Listas excluídas
            <Textarea value={lists} onChange={(e) => setLists(e.target.value)} />
          </label>
          <label className="block space-y-1">Usuários excluídos
            <Textarea value={users} onChange={(e) => setUsers(e.target.value)} />
          </label>
          <label className="block space-y-1">Outros filtros
            <Textarea value={extra} onChange={(e) => setExtra(e.target.value)} />
          </label>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Query final</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <pre className="whitespace-pre-wrap break-all rounded-xl bg-muted p-3 text-xs">{result}</pre>
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          {debug && !error && <pre className="overflow-auto text-xs">{JSON.stringify({ tokens: terms(result), ast: parse(result) }, null, 2)}</pre>}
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
