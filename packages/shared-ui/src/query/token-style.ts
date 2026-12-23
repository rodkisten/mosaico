import type { tokenize } from "../../../x-query/src/index.js";

type Token = ReturnType<typeof tokenize>[number];

export function tokenPillClass(
  meta: {
    operator: boolean;
    negative: boolean;
    hashtag: boolean;
    mention: boolean;
    account: unknown;
    listMatch: unknown;
    filter: boolean;
  },
  density: "default" | "compact" = "default",
) {
  const base =
    density === "compact"
      ? "inline-flex h-7 max-w-full items-center gap-1 rounded-md px-1.5 text-[12px] "
      : "inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[13px] ";

  if (meta.operator) {
    return base + "text-muted-foreground";
  }

  // Negativos mantêm borda tracejada, com um toque bem leve de vermelho ou cor do tipo
  if (meta.negative) {
    return (
      base +
      "border border-dashed border-red-500/30 bg-red-500/5 text-foreground/80"
    );
  }

  if (meta.hashtag) {
    return (
      base +
      "border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
    );
  }

  if (meta.mention || meta.account) {
    return (
      base +
      "border border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300"
    );
  }

  if (meta.listMatch) {
    return (
      base +
      "border border-violet-500/20 bg-violet-500/10 text-violet-700 dark:text-violet-300"
    );
  }

  if (meta.filter) {
    return (
      base +
      "border border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300"
    );
  }

  // Texto livre mantém a cor normal
  return base + "border border-border bg-secondary text-secondary-foreground";
}

export function replaceTokenRange(
  value: string,
  token: Token,
  replacement: string,
) {
  return value.slice(0, token.start) + replacement + value.slice(token.end);
}

export function removeTokenRange(
  value: string,
  token: Pick<Token, "start" | "end">,
) {
  const { start, end } = token;

  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    start < 0 ||
    end <= start ||
    end > value.length
  ) {
    return value;
  }

  const before = value.slice(0, start);
  const after = value.slice(end);

  if (!before.trim()) return after.trimStart();
  if (!after.trim()) return before.trimEnd();

  // Normalize only the deletion boundary.
  // Never rewrite whitespace inside other terms.
  return before.trimEnd() + " " + after.trimStart();
}

export function queryTokenColor(value: string) {
  return value.startsWith("-")
    ? "text-rose-400"
    : /^(AND|OR|NOT)$/i.test(value)
      ? "font-semibold text-foreground"
      : value.startsWith("#")
        ? "text-muted-foreground"
        : value.startsWith('"')
          ? "text-emerald-400"
          : /:/.test(value)
            ? "text-foreground"
            : "";
}
