import { accountTerm } from "./search-account-term";
import { ListAvatar } from "./search-list-avatar";
import type { List } from "./search-list-catalog";
import {
  diagnosticSpans,
  tokenize,
} from "../../../packages/x-query/src/index.js";

export function QueryPreview({
  query,
  lists,
}: {
  query: string;
  lists: List[];
}) {
  let tokens: ReturnType<typeof tokenize> = [];
  try {
    tokens = tokenize(query);
  } catch {
    return <p>{query}</p>;
  }
  const issues = diagnosticSpans(query);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1 rounded-xl bg-muted p-3 text-sm">
        {tokens.map((token) => {
          const list = /^(-?)list:(\d+)$/.exec(token.value);
          const account = accountTerm(token.value);
          const color = token.value.startsWith("-")
            ? "text-rose-400"
            : /^(AND|OR|NOT)$/i.test(token.value)
              ? "font-semibold text-foreground"
              : token.value.startsWith("#")
                ? "text-muted-foreground"
                : token.value.startsWith('"')
                  ? "text-emerald-400"
                  : /:/.test(token.value)
                    ? "text-foreground"
                    : "";
          return list ? (
            <a
              key={token.start}
              href={"/?section=lists&list=" + encodeURIComponent(list[2])}
              className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs hover:border-orange-500/60"
            >
              <ListAvatar list={lists.find((l) => l.id === list[2])} />
              {list[1] ? "Excluir: " : "Lista: "}
              {lists.find((l) => l.id === list[2])?.name ?? "Não identificada"}
            </a>
          ) : (
            <span key={token.start} className={color}>
              {account
                ? (account.negative ? "− " : "") +
                  account.label +
                  " @" +
                  account.handle
                : token.value}
            </span>
          );
        })}
      </div>
      {issues.map((issue, i) => (
        <p
          key={i}
          className={
            issue.severity === "error"
              ? "text-red-400"
              : "text-muted-foreground"
          }
        >
          {issue.message}. {issue.suggestion}
        </p>
      ))}
    </div>
  );
}
