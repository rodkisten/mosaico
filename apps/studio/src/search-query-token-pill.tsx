import {
  ChevronDown,
  Star,
  Hash,
  AtSign,
  UserRound,
  Reply,
  Check,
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

function renderTokenIcons({ token, lists }: { token: Token; lists: List[] }) {
  const listMatch = /^(-?)list:(\d+)$/.exec(token.value);
  const list = listMatch
    ? lists.find((item) => item.id === listMatch[2])
    : undefined;
  const hashtag = /^-?#[\p{L}\p{N}_]+$/u.test(token.value);
  const mention = /^-?@[a-z0-9_]{1,15}$/i.test(token.value);
  const account = accountTerm(token.value);
  const author = account?.role === "from:";
  return (
    <>
      {listMatch && <ListAvatar list={list} />}
      {hashtag &&
        (hashtagList(token.value, lists) ? (
          <ListAvatar list={hashtagList(token.value, lists)} />
        ) : (
          <Hash className="size-4 shrink-0 text-muted-foreground" />
        ))}
      {mention && <AtSign className="size-4 shrink-0 text-muted-foreground" />}
      {author && (
        <UserRound className="size-4 shrink-0 text-muted-foreground" />
      )}
      {account?.role === "to:" && (
        <Reply className="size-4 shrink-0 text-muted-foreground" />
      )}
    </>
  );
}

function renderTokenNavigation({
  token,
  lists,
  value,
  change,
}: {
  token: Token;
  lists: List[];
  value: string;
  change: (value: string) => void;
}) {
  const listMatch = /^(-?)list:(\d+)$/.exec(token.value);
  const hashtag = /^-?#[\p{L}\p{N}_]+$/u.test(token.value);
  const mention = /^-?@[a-z0-9_]{1,15}$/i.test(token.value);
  const account = accountTerm(token.value);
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
                  value.slice(0, token.start) +
                    account.negative +
                    role +
                    account.handle +
                    value.slice(token.end),
                )
              }
            >
              {label}
              {account.role === role && <Check className="ml-auto size-4" />}
            </DropdownMenuItem>
          ))}
        </>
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
          {hashtag ? "Explorar hashtag" : "Abrir perfil"}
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
                    value.slice(0, token.start) +
                      listMatch[1] +
                      "list:" +
                      candidate.id +
                      value.slice(token.end),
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

function tokenLabel(token: Token, lists: List[]) {
  const listMatch = /^(-?)list:(\d+)$/.exec(token.value);
  const list = listMatch
    ? lists.find((item) => item.id === listMatch[2])
    : undefined;
  const account = accountTerm(token.value);
  const negative = token.value.startsWith("-");
  return (
    <>
      {" "}
      {listMatch && negative ? "− " : ""}
      {list?.name ??
        (listMatch
          ? "Lista · " + listMatch[2].slice(-6)
          : account
            ? (negative ? "−" : "") + "@" + account.handle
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
  const account = accountTerm(token.value);
  const negative = token.value.startsWith("-");
  const operator = /^(OR|AND|NOT|\(|\))$/.test(token.value);
  if (/^(AND|OR)$/i.test(token.value)) {
    const next = token.value.toUpperCase() === "OR" ? "AND" : "OR";
    return (
      <button
        type="button"
        title={"Alternar para " + next}
        className="rounded-md border border-border px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted"
        onClick={() =>
          change(value.slice(0, token.start) + next + value.slice(token.end))
        }
      >
        {token.value.toUpperCase()}
      </button>
    );
  }
  return (
    <span
      className={
        "inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[13px] " +
        (negative
          ? "border border-dashed border-muted-foreground/40 bg-muted text-muted-foreground"
          : operator
            ? "text-muted-foreground"
            : "border border-border bg-secondary text-secondary-foreground")
      }
    >
      {renderTokenIcons({ token, lists })}
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex min-w-0 items-center gap-1"
          title={account ? account.label + " @" + account.handle : token.value}
        >
          <span className="truncate">{tokenLabel(token, lists)}</span>
          <ChevronDown className="size-3 shrink-0 opacity-50" />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56">
          {renderTokenNavigation({ token, lists, value, change })}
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
                  value.slice(0, token.start) +
                    (negative ? token.value.slice(1) : "-" + token.value) +
                    value.slice(token.end),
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
            onClick={() =>
              change(value.slice(0, token.start) + value.slice(token.end))
            }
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
          change((value.slice(0, token.start) + value.slice(token.end)).trim());
        }}
      >
        ×
      </button>
    </span>
  );
}
