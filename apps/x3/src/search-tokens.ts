export type Token = { text: string; start: number; end: number };
export type Issue = {
  start: number;
  end: number;
  message: string;
  severity: "error" | "warning";
};

export function lex(source: string): Token[] {
  const result: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const start = i;
    if (/\s/u.test(source[i])) {
      while (i < source.length && /\s/u.test(source[i])) i++;
    } else if ("()".includes(source[i])) i++;
    else {
      let quoted = false,
        escaped = false;
      while (i < source.length) {
        const c = source[i];
        if (!quoted && /[\s()]/u.test(c)) break;
        if (c === '"' && !escaped) quoted = !quoted;
        escaped = c === "\\" && !escaped;
        i++;
      }
    }
    result.push({ text: source.slice(start, i), start, end: i });
  }
  return result;
}
export const tokens = (source: string) => lex(source).map((t) => t.text);

export function diagnostics(source: string): Issue[] {
  const issues: Issue[] = [];
  const stack: Token[] = [];
  const seen = new Set<string>();
  let expecting = true;
  const parts = lex(source).filter((t) => !/^\s+$/u.test(t.text));
  const issue = (
    t: Token,
    message: string,
    severity: Issue["severity"] = "error",
  ) => issues.push({ start: t.start, end: t.end, message, severity });
  for (const t of parts) {
    const v = t.text;
    let quoted = false,
      escaped = false;
    for (const c of v) {
      if (c === '"' && !escaped) quoted = !quoted;
      escaped = c === "\\" && !escaped;
    }
    if (quoted) issue(t, "Aspas abertas");
    if (v === "(") {
      stack.push(t);
      expecting = true;
      continue;
    }
    if (v === ")") {
      if (!stack.pop()) issue(t, "Parêntese sem abertura");
      if (expecting) issue(t, "Grupo incompleto");
      expecting = false;
      continue;
    }
    if (/^(AND|OR)$/i.test(v)) {
      if (expecting) issue(t, "Operador sem termo anterior");
      expecting = true;
      continue;
    }
    if (/^NOT$/i.test(v) || v === "-") {
      expecting = true;
      continue;
    }
    expecting = false;
    if (/^-?#[\p{L}\p{M}\p{N}_]+$/u.test(v)) {
      const key = v.normalize("NFKC").toLowerCase();
      if (seen.has(key)) issue(t, "Hashtag repetida", "warning");
      seen.add(key);
    }
  }
  if (expecting && parts.length)
    issue(parts[parts.length - 1], "Expressão incompleta");
  for (const t of stack) issue(t, "Parêntese não fechado");
  return issues;
}

export function listSelection(source: string) {
  const parts = lex(source);
  const lists = parts.filter((t) => /^list:/i.test(t.text));
  const complex = parts.some(
    (t) =>
      /^(?:OR|NOT|-|\(|\))$/i.test(t.text) ||
      /^-list:/i.test(t.text) ||
      /^(?:links|linksre|textre):/i.test(t.text),
  );
  const editable =
    lists.length === 1 &&
    /^\d{1,30}$/.test(lists[0].text.slice(5)) &&
    !complex &&
    !diagnostics(source).some((i) => i.severity === "error");
  return { id: editable ? lists[0].text.slice(5) : "", editable };
}

export function replaceList(source: string, id: string) {
  if (!/^\d{1,30}$/.test(id) || !listSelection(source).editable)
    throw Error("Ambiguous list query");
  const token = lex(source).find((t) => /^list:\d+$/i.test(t.text))!;
  return (
    source.slice(0, token.start) +
    token.text.slice(0, 5) +
    id +
    source.slice(token.end)
  );
}

export function tokenColor(token: string) {
  if (/^-|^NOT$/i.test(token)) return "#f87171";
  if (/^(AND|OR)$/i.test(token)) return "#c084fc";
  if (token.startsWith('"')) return "#4ade80";
  if (token.startsWith("#")) return "#38bdf8";
  if (/^[@$]/.test(token)) return "#fbbf24";
  if (/^\w+:/.test(token)) return "#60a5fa";
  if (/^[()]$/.test(token)) return "#a78bfa";
  return "inherit";
}
