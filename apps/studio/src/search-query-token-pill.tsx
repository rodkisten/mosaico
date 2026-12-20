import {
  ChevronDown,
  Star,
  Hash,
  AtSign,
  UserRound,
  Reply,
  Check,
  Filter,
} from "lucide-react";
import { toggleFavoriteTerm, useFavoriteTerms } from "./search-favorite-terms";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "@/components/ui/dropdown-menu";
import { accountTerm } from "./search-account-term";
import { hashtagList } from "./search-hashtags";
import { ListAvatar } from "./search-list-avatar";
import type { List } from "./search-list-catalog";
import type { tokenize } from "../../../packages/x-query/src/index.js";

type Token = ReturnType<typeof tokenize>[number];

type Edit = {
  start: number;
  end: number;
  source: string;
};

// ============================================================================
// 🚨 AGENT: EXTRAIR `parseTokenMeta` E `removeTokenRange` PARA `./search-token-meta.ts` 🚨
// Motivo: Evita recalcular regexes (`list:`, `#hashtag`, `@mention`, `accountTerm`)
// e `hashtagList` várias vezes entre ícone, navegação, label e pill.
// ============================================================================
function parseTokenMeta(token: Token, lists: List[]) {
  const listMatch = /^(-?)list:(\d+)$/.exec(token.value);
  const list = listMatch
    ? lists.find((item) => item.id === listMatch[2])
    : undefined;
  const hashtag = /^-?#[\p{L}\p{N}_]+$/u.test(token.value);
  const matchedHashtagList = hashtag
    ? hashtagList(token.value, lists)
    : undefined;
  const mention = /^-?@[a-z0-9_]{1,15}$/i.test(token.value);
  const account = accountTerm(token.value);
  const filter =
    /^-?(?:filter|min_faves|max_faves|min_retweets|min_replies|since|until|lang|url|near|within):/i.test(
      token.value,
    );
  const negative = token.value.startsWith("-");
  const operator = /^(OR|AND|NOT|\(|\))$/i.test(token.value);

  return {
    listMatch,
    list,
    hashtag,
    matchedHashtagList,
    mention,
    account,
    filter,
    negative,
    operator,
  };
}

function tokenPillClass(meta: ReturnType<typeof parseTokenMeta>) {
  const base =
    "inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[13px] ";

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

function replaceTokenRange(value: string, token: Token, replacement: string) {
  return value.slice(0, token.start) + replacement + value.slice(token.end);
}

function removeTokenRange(value: string, token: Token) {
  return (value.slice(0, token.start) + value.slice(token.end))
    .replace(/\s{2,}/g, " ")
    .trim();
}

function buildTokenDeepLink(
  token: Token,
  meta: ReturnType<typeof parseTokenMeta>,
) {
  if (meta.hashtag) {
    return (
      "twitter://search?" +
      new URLSearchParams({
        query: token.value.replace(/^-/, ""),
        f: "live",
      })
    );
  }

  if (meta.mention || meta.account) {
    const screenName = token.value.replace(/^-?(?:@|from:|to:)/, "");
    return (
      "twitter://user?" +
      new URLSearchParams({
        screen_name: screenName,
      })
    );
  }

  if (meta.listMatch) {
    return (
      "twitter://search?" +
      new URLSearchParams({
        query: "list:" + meta.listMatch[2],
        f: "live",
      })
    );
  }

  return null;
}

function renderTokenIcons({
  meta,
}: {
  meta: ReturnType<typeof parseTokenMeta>;
}) {
  const {
    listMatch,
    list,
    hashtag,
    matchedHashtagList,
    mention,
    account,
    filter,
    negative,
  } = meta;
  const author = account?.role === "from:";
  const iconColor = negative ? "text-red-500" : "text-emerald-500";
  const iconClass = `size-4 shrink-0 ${iconColor}`;

  return (
    <>
      {listMatch && <ListAvatar list={list} />}
      {hashtag &&
        (matchedHashtagList ? (
          <ListAvatar list={matchedHashtagList} />
        ) : (
          <Hash className={iconClass} />
        ))}
      {mention && <AtSign className={iconClass} />}
      {author && <UserRound className={iconClass} />}
      {account?.role === "to:" && <Reply className={iconClass} />}
      {filter && <Filter className={iconClass} />}
    </>
  );
}

function renderTokenNavigation({
  token,
  meta,
  lists,
  value,
  change,
}: {
  token: Token;
  meta: ReturnType<typeof parseTokenMeta>;
  lists: List[];
  value: string;
  change: (value: string) => void;
}) {
  const { listMatch, hashtag, mention, account } = meta;
  const deepLink = buildTokenDeepLink(token, meta);

  return (
    <>
      {account && (
        <>
          <div className="px-2 py-1 text-xs text-muted-foreground">
            {account.label} @{account.handle}
          </div>
          {(
            [
              ["from:", "Publicado por"],
              ["@", "Menção a"],
              ["to:", "Resposta para"],
            ] as const
          ).map(([role, label]) => (
            <DropdownMenuItem
              key={role}
              onClick={() =>
                change(
                  replaceTokenRange(
                    value,
                    token,
                    account.negative + role + account.handle,
                  ),
                )
              }
            >
              {label}
              {account.role === role && <Check className="ml-auto size-4" />}
            </DropdownMenuItem>
          ))}
        </>
      )}
      {deepLink && (
        <DropdownMenuItem onClick={() => location.assign(deepLink)}>
          Abrir no app do X ↗
        </DropdownMenuItem>
      )}
      {(hashtag || mention || account) && (
        <DropdownMenuItem
          onClick={() =>
            window.open(
              hashtag
                ? "https://x.com/search?q=" +
                    encodeURIComponent(token.value.replace(/^-/, ""))
                : "https://x.com/" +
                    token.value.replace(/^-?(?:@|from:|to:)/, ""),
              "_blank",
              "noopener,noreferrer",
            )
          }
        >
          {hashtag
            ? "Explorar hashtag no navegador"
            : "Abrir perfil no navegador"}
        </DropdownMenuItem>
      )}
      {listMatch && lists.length > 0 && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Trocar lista</DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-64 w-56 overflow-y-auto">
            {lists.map((candidate) => (
              <DropdownMenuItem
                key={candidate.id}
                disabled={candidate.id === listMatch[2]}
                onClick={() =>
                  change(
                    replaceTokenRange(
                      value,
                      token,
                      listMatch[1] + "list:" + candidate.id,
                    ),
                  )
                }
              >
                <ListAvatar list={candidate} />
                <span className="truncate">{candidate.name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
    </>
  );
}

function tokenLabel(token: Token, meta: ReturnType<typeof parseTokenMeta>) {
  const { listMatch, list, hashtag, account, negative } = meta;

  return (
    <>
      {listMatch && negative ? "− " : ""}
      {list?.name ??
        (listMatch
          ? "Lista · " + listMatch[2].slice(-6)
          : account
            ? (negative ? "−" : "") + "@" + account.handle
            : hashtag
              ? (negative ? "−" : "") + token.value.replace(/^-?#/, "")
              : token.value)}
    </>
  );
}

export function QueryTokenPill({
  token,
  lists,
  value,
  change,
  onEdit,
}: {
  token: Token;
  lists: List[];
  value: string;
  change: (value: string) => void;
  onEdit: (edit: Edit) => void;
}) {
  const favorites = useFavoriteTerms();
  const favorite = favorites.includes(token.value);
  const meta = parseTokenMeta(token, lists);
  const { account, negative, operator } = meta;

  if (/^(AND|OR)$/i.test(token.value)) {
    const next = token.value.toUpperCase() === "OR" ? "AND" : "OR";
    return (
      <button
        type="button"
        title={"Alternar para " + next}
        className="rounded-md border border-border px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted"
        onClick={() => change(replaceTokenRange(value, token, next))}
      >
        {token.value.toUpperCase()}
      </button>
    );
  }

  return (
    <span className={tokenPillClass(meta)}>
      {renderTokenIcons({ meta })}
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex min-w-0 items-center gap-1"
          title={account ? account.label + " @" + account.handle : token.value}
        >
          <span className="truncate">{tokenLabel(token, meta)}</span>
          {/* <ChevronDown className="size-3 shrink-0 opacity-50" /> */}
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56">
          {renderTokenNavigation({ token, meta, lists, value, change })}
          {!operator && (
            <DropdownMenuItem onClick={() => toggleFavoriteTerm(token.value)}>
              <Star className={favorite ? "fill-current" : ""} />
              {favorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={() => {
              onEdit({
                start: token.start,
                end: token.end,
                source: value,
              });
            }}
          >
            Editar termo
          </DropdownMenuItem>
          {!operator && (
            <DropdownMenuItem
              onClick={() =>
                change(
                  replaceTokenRange(
                    value,
                    token,
                    negative ? token.value.slice(1) : "-" + token.value,
                  ),
                )
              }
            >
              {negative ? "Incluir" : "Excluir"}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            onClick={() => {
              void navigator.clipboard.writeText(token.value).catch(() => {});
            }}
          >
            Copiar termo
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onClick={() => change(removeTokenRange(value, token))}
          >
            Remover
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <button
        type="button"
        aria-label={"Remover " + token.value}
        className="grid size-6 shrink-0 place-items-center rounded hover:bg-background"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          change(removeTokenRange(value, token));
        }}
      >
        ×
      </button>
    </span>
  );
}
