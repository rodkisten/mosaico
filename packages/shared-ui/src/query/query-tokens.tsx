import type { QueryInlineRenderer } from "./query-inline-editor";
import type { ReactNode } from "react";
import type { tokenize } from "../../../x-query/src/index.js";
import { implicitOperator } from "./implicit-operator";

type Token = ReturnType<typeof tokenize>[number];

export type QueryTokensProps = {
  tokens: Token[];
  value: string;
  change: (value: string) => void;
  density?: "default" | "compact";
  renderToken: (token: Token) => ReactNode;
  renderInlineEditor?: QueryInlineRenderer;
};

export function QueryTokens({
  tokens,
  value,
  change,
  density = "default",
  renderToken,
  renderInlineEditor,
}: QueryTokensProps) {
  return tokens.map((token, index) => {
    const previous = tokens[index - 1];

    const operator = previous
      ? implicitOperator(previous.value, token.value)
      : undefined;

    return (
      <div key={token.start} className="contents">
        {previous && operator && (
          <button
            type="button"
            className={
              density === "compact"
                ? "rounded px-1 text-[10px] font-medium text-muted-foreground/60 hover:bg-muted hover:text-foreground"
                : "rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground/60 hover:bg-muted hover:text-foreground"
            }
            data-implicit-operator=""
            title="Operador implícito: alternar operador lógico"
            onClick={() => {
              const next = operator === "OR" ? "AND" : "OR";

              change(
                value.slice(0, previous.end) +
                  ` ${next} ` +
                  value.slice(token.start),
              );
            }}
          >
            {operator}
          </button>
        )}
        {renderInlineEditor?.(token) ?? renderToken(token)}
      </div>
    );
  });
}
