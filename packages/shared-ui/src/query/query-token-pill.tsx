export const defaultPillStyles = {
  "pill1": "px-2 py-1 text-xs text-muted-foreground",
  "pill2": "ml-auto size-4",
  "pill3": "max-h-64 w-56 overflow-y-auto",
  "pill4": "truncate",
  "pill5": "rounded-md border border-border px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted",
  "pill6": "flex min-w-0 items-center gap-1",
  "pill7": "truncate",
  "pill8": "size-3 shrink-0 opacity-50",
  "pill9": "w-56",
  "pill10": "px-2 py-1 text-xs text-muted-foreground",
  "pill11": "text-emerald-500",
  "pill12": "ml-auto size-4 text-emerald-500",
  "pill13": "text-red-500",
  "pill14": "ml-auto size-4 text-red-500",
  "pill15": "my-1 border-t",
  "pill16": "grid size-6 shrink-0 place-items-center rounded hover:bg-background",
  "pillIconPositive": "text-emerald-500",
  "pillIconNegative": "text-red-500",
  "pillIconBase": "size-4 shrink-0",
  "pillFavorite": "fill-current"
};
export type QueryPillStyles = typeof defaultPillStyles;
import type { ComponentType, ReactNode } from "react";
import type { tokenize } from "../../../x-query/src/index.js";
import type { QueryListOption } from "./query-suggestions";
import { tokenPillClass, replaceTokenRange, removeTokenRange } from "./token-style";
import { accountTerm } from "./account-term";

type MenuProps = { children?: ReactNode; className?: string };
type MenuItemProps = MenuProps & { onClick?: () => void; disabled?: boolean; variant?: "destructive" };
type IconProps = { className?: string };
export type TokenUI<L extends QueryListOption> = {
  DropdownMenu: ComponentType<MenuProps>;
  DropdownMenuTrigger: ComponentType<MenuProps & { title?: string }>;
  DropdownMenuContent: ComponentType<MenuProps>;
  DropdownMenuItem: ComponentType<MenuItemProps>;
  DropdownMenuSub: ComponentType<MenuProps>;
  DropdownMenuSubTrigger: ComponentType<MenuProps>;
  DropdownMenuSubContent: ComponentType<MenuProps>;
  Star: ComponentType<IconProps>;
  Hash: ComponentType<IconProps>;
  AtSign: ComponentType<IconProps>;
  UserRound: ComponentType<IconProps>;
  Reply: ComponentType<IconProps>;
  Check: ComponentType<IconProps>;
  Filter: ComponentType<IconProps>;
  ListAvatar: ComponentType<{ list?: L }>;
};

function hashtagList<L extends QueryListOption>(term: string, lists: L[]) {
  const name = term.replace(/^-?#/, "").toLowerCase();
  return lists.find((list) => list.name.trim().replace(/^#/, "").toLowerCase() === name);
}

type Token = ReturnType<typeof tokenize>[number];

type Edit = {
  start: number;
  end: number;
  source: string;
};

function parseTokenMeta<L extends QueryListOption>(token: Token, lists: L[]) {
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

function buildTokenDeepLink<L extends QueryListOption>(
  token: Token,
  meta: ReturnType<typeof parseTokenMeta<L>>,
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

function renderTokenIcons<L extends QueryListOption>({
  meta,
  ui,
  styles,
}: {
  styles: QueryPillStyles;
  ui: TokenUI<L>;
  meta: ReturnType<typeof parseTokenMeta<L>>;
}) {
  const { ListAvatar, Hash, AtSign, UserRound, Reply, Filter } = ui;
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
  const iconColor = negative ? styles.pillIconNegative : styles.pillIconPositive;
  const iconClass = `${styles.pillIconBase} ${iconColor}`;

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

function renderTokenNavigation<L extends QueryListOption>({
  token,
  meta,
  lists,
  value,
  change,
  ui,
}: {
  ui: TokenUI<L>;
  token: Token;
  meta: ReturnType<typeof parseTokenMeta>;
  lists: L[];
  value: string;
  change: (value: string) => void;
}) {
  const { DropdownMenuItem, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent, Check, ListAvatar } = ui;
  const { listMatch, hashtag, mention, account } = meta;
  const deepLink = buildTokenDeepLink(token, meta);

  return (
    <>
      {account && (
        <>
          <div className={styles.pill1}>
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
              {account.role === role && <Check className={styles.pill2} />}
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
          <DropdownMenuSubContent className={styles.pill3}>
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
                <span className={styles.pill4}>{candidate.name}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
      )}
    </>
  );
}

function tokenLabel<L extends QueryListOption>(token: Token, meta: ReturnType<typeof parseTokenMeta>) {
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

export function QueryTokenPill<L extends QueryListOption>({
  token,
  lists,
  value,
  change,
  onEdit,
  ui,
  favorites,
  toggleFavoriteTerm,
  classNames,
  getPillClass = tokenPillClass,
}: {
  classNames?: Partial<QueryPillStyles>;
  getPillClass?: typeof tokenPillClass;
  ui: TokenUI<L>;
  favorites: readonly string[];
  toggleFavoriteTerm: (term: string) => void;
  token: Token;
  lists: L[];
  value: string;
  change: (value: string) => void;
  onEdit: (edit: Edit) => void;
}) {
  const { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, Star } = ui;
  const styles = { ...defaultPillStyles, ...classNames };
  const favorite = favorites.includes(token.value);
  const meta = parseTokenMeta(token, lists);
  const { account, negative, operator } = meta;

  if (/^(AND|OR)$/i.test(token.value)) {
    const next = token.value.toUpperCase() === "OR" ? "AND" : "OR";
    return (
      <button
        type="button"
        title={"Alternar para " + next}
        className={styles.pill5}
        onClick={() => change(replaceTokenRange(value, token, next))}
      >
        {token.value.toUpperCase()}
      </button>
    );
  }

  return (
    <span className={getPillClass(meta)}>
      {renderTokenIcons({ meta, ui, styles })}
      <DropdownMenu>
        <DropdownMenuTrigger
          className={styles.pill6}
          title={account ? account.label + " @" + account.handle : token.value}
        >
          <span className={styles.pill7}>{tokenLabel(token, meta)}</span>
          {/* <ChevronDown className={styles.pill8} /> */}
        </DropdownMenuTrigger>
        <DropdownMenuContent className={styles.pill9}>
          {!operator && (
            <>
              <div className={styles.pill10}>Condição do termo</div>
              <DropdownMenuItem onClick={() => { if (negative) change(replaceTokenRange(value, token, token.value.slice(1))); }}>
                <span className={styles.pill11}>+</span> Incluir nos resultados
                {!negative && <ui.Check className={styles.pill12} />}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { if (!negative) change(replaceTokenRange(value, token, "-" + token.value)); }}>
                <span className={styles.pill13}>−</span> Excluir dos resultados
                {negative && <ui.Check className={styles.pill14} />}
              </DropdownMenuItem>
              <div className={styles.pill15} />
            </>
          )}
          {renderTokenNavigation({ token, meta, lists, value, change, ui, styles })}
          {!operator && (
            <DropdownMenuItem onClick={() => toggleFavoriteTerm(token.value)}>
              <Star className={favorite ? styles.pillFavorite : ""} />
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
            Remover da query
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <button
        type="button"
        aria-label={"Remover " + token.value}
        className={styles.pill16}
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
