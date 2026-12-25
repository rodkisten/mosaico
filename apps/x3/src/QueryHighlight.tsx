import { cva } from "class-variance-authority";
import { lex, diagnostics } from "./search-tokens";
import { searchTokenVariants, tokenKind } from "./search-token-variants";

const highlightVariants = cva("min-w-0 font-mono", {
  variants: {
    density: {
      compact: "truncate text-xs",
      default: "whitespace-pre-wrap break-all text-sm",
    },
  },
  defaultVariants: {
    density: "default",
  },
});

export function QueryHighlight({
  query,
  density = "default",
}: {
  query: string;
  density?: "compact" | "default";
}) {
  const issues = diagnostics(query);

  return (
    <span
      className={highlightVariants({ density })}
      aria-label="Query destacada"
      title={query}
    >
      {lex(query).map((token) => {
        const issue = issues.find(
          (item) => item.start < token.end && item.end > token.start,
        );

        return (
          <span
            key={token.start}
            title={issue?.message}
            className={searchTokenVariants({
              kind: tokenKind(token.text),
              severity: issue?.severity ?? "none",
            })}
          >
            {token.text}
          </span>
        );
      })}
    </span>
  );
}
