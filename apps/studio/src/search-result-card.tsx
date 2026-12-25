import { buildXSearchDestination } from "../../../packages/shared-ui/src/navigation/x-destination";
import { useKeyboardViewport } from "../../../packages/shared-ui/src/query/use-keyboard-viewport";
import { useState } from "react";
import { openXNative } from "./x-native-link";
import { recordSearch } from "./search-memory-client";
import { tokenize } from "../../../packages/x-query/src/index.js";
import { parse } from "./search-compiler";
import type { useSearchLists } from "./search-list-catalog";
import { QueryPreview } from "./search-query-result";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type SearchResultCardProps = {
  result: string;
  error: ReturnType<typeof import("./search-compiler").compileSearch>["error"];
  debug: boolean;
  sort: string;
  catalog: ReturnType<typeof useSearchLists>;
};

export function SearchResultCard({
  result,
  error,
  debug,
  sort,
  catalog,
}: SearchResultCardProps) {
  const [copied, setCopied] = useState(false);
  const query = result;
  const { web } = buildXSearchDestination(query, sort === "live");
  const { app: native } = buildXSearchDestination(query);

  const keyboard = useKeyboardViewport();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Query final</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <QueryPreview query={result} lists={catalog.lists} />
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        {debug && !error && (
          <pre className="overflow-auto text-xs">
            {JSON.stringify(
              { tokens: tokenize(result), ast: parse(result) },
              null,
              2,
            )}
          </pre>
        )}
      </CardContent>
      <div
        data-search-action-bar=""
        hidden={keyboard.open}
        className={
          keyboard.open
            ? "hidden!"
            : "pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
        }
      >
        <div className="pointer-events-auto mx-auto max-w-xl space-y-0.5 rounded-2xl border border-white/10 bg-background/80 p-1.5 shadow-[0_8px_40px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.15)] backdrop-blur-2xl backdrop-saturate-150">
          {error && (
            <p role="status" className="truncate px-2 text-xs text-red-400">
              {error}
            </p>
          )}
          <Button
            className="h-9 w-full rounded-full bg-[#1DA1F2] text-white hover:bg-[#168bd2]"
            disabled={!!error}
            onClick={() => {
              recordSearch(result, sort);
              openXNative(native, web);
            }}
          >
            Abrir no X
          </Button>
          <div className="grid grid-cols-2 gap-2">
            <Button
              className="h-7 w-full rounded-full"
              variant="outline"
              disabled={!!error}
              onClick={() => {
                recordSearch(result, sort);
                window.location.href = web;
              }}
            >
              Pesquisar via web
            </Button>
            <Button
              className="h-7 w-full rounded-full"
              variant="ghost"
              disabled={!!error}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(result);
                  setCopied(true);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? "Copiado" : "Copiar query"}
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
