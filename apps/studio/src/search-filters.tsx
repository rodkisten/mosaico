import type { useSearchLists } from "./search-list-catalog";
import { ListPicker } from "./search-list-picker";
import { QueryEditor } from "./search-query-editor";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";

export function SearchFilters({
  catalog,
  catalogIds,
  administrative,
  video,
  replies,
  reposts,
  debug,
  excludeAllLists,
  lists,
  users,
  extra,
  setVideo,
  setReplies,
  setReposts,
  setDebug,
  setExcludeAllLists,
  setLists,
  setUsers,
  setExtra,
}: {
  catalog: ReturnType<typeof useSearchLists>;
  catalogIds: string[];
  administrative: boolean;
  video: boolean;
  replies: boolean;
  reposts: boolean;
  debug: boolean;
  excludeAllLists: boolean;
  lists: string;
  users: string;
  extra: string;
  setVideo: (value: boolean) => void;
  setReplies: (value: boolean) => void;
  setReposts: (value: boolean) => void;
  setDebug: (value: boolean) => void;
  setExcludeAllLists: (value: boolean) => void;
  setLists: (value: string) => void;
  setUsers: (value: string) => void;
  setExtra: (value: string) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Filtros</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {(
          [
            ["Somente vídeos nativos", video, setVideo],
            ["Excluir respostas", replies, setReplies],
            ["Excluir reposts", reposts, setReposts],
            ["Debug", debug, setDebug],
          ] as const
        ).map(([label, value, setter]) => (
          <label key={label} className="flex items-center justify-between">
            {label}
            <Switch checked={value} onCheckedChange={setter} />
          </label>
        ))}
        <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-muted/30 p-3">
          <input
            type="checkbox"
            checked={excludeAllLists}
            onChange={(event) => setExcludeAllLists(event.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-foreground"
          />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">
              Excluir de todas as minhas listas
            </span>
            <span className="block text-xs text-muted-foreground">
              {catalogIds.length
                ? catalogIds.length + " listas do catálogo · -list:ID"
                : "Sincronize o catálogo para carregar suas listas."}
            </span>
          </span>
        </label>
        {administrative ? (
          <ListPicker
            catalog={catalog}
            value={lists.split(/\s+/).filter(Boolean)}
            onChange={(ids) => setLists(ids.join("\n"))}
          />
        ) : (
          <label className="block space-y-1">
            IDs de listas excluídas
            <Textarea
              className="field-sizing-content min-h-10 resize-none !text-base"
              value={lists}
              onChange={(e) => setLists(e.target.value)}
            />
          </label>
        )}
        <label className="block space-y-1">
          Usuários excluídos
          <Textarea
            className="field-sizing-content min-h-10 resize-none !text-base"
            value={users}
            onChange={(e) => setUsers(e.target.value)}
          />
        </label>
        <label className="block space-y-1">
          Outros filtros
          <QueryEditor
            lists={catalog.lists}
            label="Outros filtros"
            value={extra}
            onChange={setExtra}
          />
        </label>
      </CardContent>
    </Card>
  );
}
