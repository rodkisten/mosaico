import { hashtagList } from "./query-suggestions";
import type { ComponentType, ReactNode } from "react";
import type { tokenize } from "../../../x-query/src/index.js";
import type { QueryListOption } from "./query-suggestions";
import {
  tokenPillClass,
  replaceTokenRange,
  removeTokenRange,
} from "./token-style";
import { accountTerm } from "./account-term";
import { QueryTokenRemove } from "./query-token-remove";

type MenuProps = { children?: ReactNode; className?: string };
type MenuItemProps = MenuProps & {
  onClick?: () => void;
  disabled?: boolean;
  variant?: "destructive";
};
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
  CirclePlus: ComponentType<IconProps>;
  CircleMinus: ComponentType<IconProps>;
  Smartphone: ComponentType<IconProps>;
  Globe: ComponentType<IconProps>;
  ListFilter: ComponentType<IconProps>;
  Pencil: ComponentType<IconProps>;
  Copy: ComponentType<IconProps>;
  Trash2: ComponentType<IconProps>;
  ListAvatar: ComponentType<{ list?: L }>;
};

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
}: {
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
  const iconColor = negative ? "text-red-500" : "text-emerald-500";
  const iconClass = `${"size-4 shrink-0"} ${iconColor}`;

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
  const {
    DropdownMenuItem,
    DropdownMenuSub,
    DropdownMenuSubTrigger,
    DropdownMenuSubContent,
    Check,
    ListAvatar,
  } = ui;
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
              {role === "from:" ? (
                <ui.UserRound className="size-4" />
              ) : role === "@" ? (
                <ui.AtSign className="size-4" />
              ) : (
                <ui.Reply className="size-4" />
              )}
              {label}
              {account.role === role && <Check className="ml-auto size-4" />}
            </DropdownMenuItem>
          ))}
        </>
      )}
      {deepLink && (
        <DropdownMenuItem onClick={() => location.assign(deepLink)}>
          <ui.Smartphone className="size-4" />
          Abrir no app do X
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
          <ui.Globe className="size-4" />
          {hashtag
            ? "Explorar hashtag no navegador"
            : "Abrir perfil no navegador"}
        </DropdownMenuItem>
      )}
      {listMatch && lists.length > 0 && (
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <ui.ListFilter className="size-4" />
            Trocar lista
          </DropdownMenuSubTrigger>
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

export function QueryTokenPill<L extends QueryListOption>({
  token,
  lists,
  value,
  change,
  onEdit,
  ui,
  favorites,
  toggleFavoriteTerm,
  density = "default",
}: {
  density?: "default" | "compact";
  ui: TokenUI<L>;
  favorites: readonly string[];
  toggleFavoriteTerm: (term: string) => void;
  token: Token;
  lists: L[];
  value: string;
  change: (value: string) => void;
  onEdit: (edit: Edit) => void;
}) {
  const {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
    Star,
  } = ui;
  const favorite = favorites.includes(token.value);
  const meta = parseTokenMeta(token, lists);
  const { account, negative, operator } = meta;

  const remove = () => change(removeTokenRange(value, token));

  if (operator) {
    const binary = /^(AND|OR)$/i.test(token.value);
    const next = token.value.toUpperCase() === "OR" ? "AND" : "OR";

    return (
      <span className={tokenPillClass(meta, density)}>
        {binary ? (
          <button
            type="button"
            title={"Alternar para " + next}
            className={
              density === "compact"
                ? "rounded px-1 text-[10px] font-medium hover:bg-muted"
                : "rounded-md px-2 py-1 text-xs font-semibold hover:bg-muted"
            }
            onClick={() => change(replaceTokenRange(value, token, next))}
          >
            {token.value.toUpperCase()}
          </button>
        ) : (
          <span className="px-1 font-medium">{token.value.toUpperCase()}</span>
        )}
        <QueryTokenRemove
          label={token.value}
          density={density}
          onRemove={remove}
        />
      </span>
    );
  }

  return (
    <span className={tokenPillClass(meta, density)}>
      {renderTokenIcons({ meta, ui })}
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex min-w-0 items-center gap-1"
          title={account ? account.label + " @" + account.handle : token.value}
        >
          <span className="truncate">{tokenLabel(token, meta)}</span>
          {/* <ChevronDown className="size-3 shrink-0 opacity-50" /> */}
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56">
          {!operator && (
            <>
              <div className="px-2 py-1 text-xs text-muted-foreground">
                Condição do termo
              </div>
              <DropdownMenuItem
                onClick={() => {
                  if (negative)
                    change(
                      replaceTokenRange(value, token, token.value.slice(1)),
                    );
                }}
              >
                <ui.CirclePlus className="size-4 text-emerald-500" /> Incluir
                nos resultados
                {!negative && (
                  <ui.Check className="ml-auto size-4 text-emerald-500" />
                )}
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  if (!negative)
                    change(replaceTokenRange(value, token, "-" + token.value));
                }}
              >
                <ui.CircleMinus className="size-4 text-red-500" /> Excluir dos
                resultados
                {negative && (
                  <ui.Check className="ml-auto size-4 text-red-500" />
                )}
              </DropdownMenuItem>
              <div className="my-1 border-t" />
            </>
          )}
          {renderTokenNavigation({ token, meta, lists, value, change, ui })}
          {!operator && (
            <DropdownMenuItem onClick={() => toggleFavoriteTerm(token.value)}>
              <Star className={favorite ? "size-4 fill-current" : "size-4"} />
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
            <ui.Pencil className="size-4" />
            Editar termo
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              void navigator.clipboard.writeText(token.value).catch(() => {});
            }}
          >
            <ui.Copy className="size-4" />
            Copiar termo
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={remove}>
            <ui.Trash2 className="size-4" />
            Remover da query
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <QueryTokenRemove
        label={token.value}
        density={density}
        onRemove={remove}
      />
    </span>
  );
}
