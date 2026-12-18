import {
  compileBlockTerm,
  parseQueryBlocks,
  parseLocalDirectives,
  type Node,
  type Group,
} from "../../../packages/x-query/src/index.js";

export function normalize(input: string) {
  return input
    .trim()
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const handle = line.trim().match(/^@([a-z0-9_]{1,15})$/i);
      if (handle) return "from:" + handle[1];
      if (!/^https?:\/\//i.test(line)) return line.trim();
      const url = new URL(line);
      if (!/^(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com$/i.test(url.hostname)) {
        throw new Error("URL não suportada");
      }
      if (url.username || url.password) throw Error("URL inválida");
      if (/^\/search\/?$/.test(url.pathname)) {
        const query = url.searchParams.get("q")?.trim();
        if (!query) throw Error("URL de pesquisa sem query");
        return "(" + query + ")";
      }
      const list = url.pathname.match(/^\/i\/lists\/(\d+)\/?$/);
      const tweet = url.pathname.match(
        /^\/(?:[\w]+|i\/web)\/status\/(\d+)\/?$/,
      );
      const user = url.pathname.match(/^\/([a-z0-9_]{1,15})\/?$/i);
      if (list) return "list:" + list[1];
      if (tweet) return "conversation_id:" + tweet[1];
      if (
        user &&
        !/^(home|search|explore|settings|notifications|messages|i)$/i.test(
          user[1],
        )
      ) {
        return "from:" + user[1];
      }
      throw new Error("URL do X não suportada");
    })
    .join(" ");
}

function serialize(
  node: Node,
  parent?: Group["op"],
  inverted = false,
): string {
  const negative = Boolean(node.not) !== inverted;
  if (node.kind === "term") {
    const value = node.type === "raw"
      ? node.value
      : compileBlockTerm({ ...node, not: false });
    return negative ? "-" + value : value;
  }
  const op = negative ? (node.op === "AND" ? "OR" : "AND") : node.op;
  const parts = [...new Set(node.children
    .map((child) => serialize(child, op, negative))
    .filter(Boolean))];
  const value = parts.join(op === "OR" ? " OR " : " ");
  return parts.length > 1 && parent && parent !== op ? "(" + value + ")" : value;
}

function conjuncts(node: Node): Node[] {
  return node.kind === "group" && node.op === "AND" && !node.not
    ? node.children.flatMap(conjuncts)
    : [node];
}

export function parse(query: string): Group {
  if (parseLocalDirectives(query).local.length) {
    throw new Error("Operadores locais exigem o XStudio.");
  }
  return parseQueryBlocks(query);
}

type SearchInput = {
  managedListIds?: string[];
  query: string;
  custom: string;
  extra: string;
  video: boolean;
  replies: boolean;
  reposts: boolean;
  lists: string;
  users: string;
  likes: number;
  shares: number;
  comments: number;
  since: string;
  until: string;
};

function buildFilters(input: SearchInput, ids: string[], handles: string[]) {
  const {
    likes,
    shares,
    comments,
    since,
    until,
    replies,
    reposts,
    extra,
    video,
  } = input;
  return [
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
}

export function compileSearch(input: SearchInput) {
  const { query, custom, lists, users, since, until } = input;
  let result = "";
  let error = "";
  try {
    const ids = lists.split(/[\s,]+/).filter(Boolean);
    if (ids.some((id) => !/^\d+$/.test(id)))
      throw new Error("ID de lista inválido");
    const handles = users
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((u) => u.replace(/^@/, ""));
    if (handles.some((u) => !/^[a-z0-9_]{1,15}$/i.test(u)))
      throw new Error("Usuário inválido");
    const filters = buildFilters(input, ids, handles);

    const content = normalize(query);
    // Imported constraints are authored terms, not disposable UI defaults.
    const managed = new Set(filters);
    if (since && until && since >= until)
      throw new Error("Intervalo de datas inválido");
    const managedKeys = new Set(
      [...managed].flatMap((value) =>
        conjuncts(parse(value)).map((node) => serialize(node, "AND")),
      ),
    );
    const clean = (value: string) =>
      conjuncts(parse(value))
        .map((node) => serialize(node, "AND"))
        .filter((value) => value && !managedKeys.has(value));
    result = [
      ...new Set([
        ...clean(custom),
        ...clean(content),
        ...filters.flatMap((value) =>
          conjuncts(parse(value)).map((node) => serialize(node, "AND")),
        ),
      ]),
    ].join(" ");
    parse(result);
    if (!content && !custom.trim()) throw new Error("Informe uma pesquisa");
  } catch (cause) {
    error = cause instanceof Error ? cause.message : "Query inválida";
  }
  return { result, error };
}
