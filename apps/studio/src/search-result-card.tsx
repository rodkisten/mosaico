import { useState } from "react";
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
  const encoded = encodeURIComponent(result);
  const web =
    "https://x.com/search?q=" + encoded + (sort === "live" ? "&f=live" : "");
  const native = "twitter://search?query=" + encoded;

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
        <Button
          className="w-full"
          disabled={!!error}
          onClick={() => {
            window.location.href = native;
          }}
        >
          Abrir no X
        </Button>
        <Button
          className="w-full"
          variant="outline"
          disabled={!!error}
          onClick={() => {
            window.location.href = web;
          }}
        >
          Pesquisar via web
        </Button>
        <Button
          className="w-full"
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
      </CardContent>
    </Card>
  );
}
