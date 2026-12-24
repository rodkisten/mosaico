"use client";

import type { ReactNode } from "react";
import { Logo } from "./studio-logo";
import { RelayStudio } from "./relay-studio";
import { ListManager } from "./list-manager";
import { Navigation, navigation } from "./studio-navigation";
import { Button } from "@/components/ui/button";
import { Search, X } from "lucide-react";
import { QueryEditor } from "./search-query-editor";

const platforms = [
  { id: "all", label: "Todas" },
  { id: "x", label: "X" },
  { id: "instagram", label: "Instagram" },
] as const;

type SearchState = {
  section: (typeof navigation)[number]["id"];
  platform: (typeof platforms)[number]["id"];
  q: string;
  list: string;
  relayTab: Exclude<import("./relay-request").Section, "channel-stats">;
  relayOffset: number;
  relayStatus: string;
  relayDestination: string;
};

export type ShellProps = {
  search: SearchState;
  onChange: (patch: Partial<SearchState>) => void;
  children: ReactNode;
};

export function StudioShell({ search, onChange, children }: ShellProps) {
  const section = navigation.find((item) => item.id === search.section);
  return (
    <div className="mx-auto min-h-dvh max-w-7xl md:grid md:grid-cols-[220px_1fr]">
      <aside className="border-white/10 px-5 py-5 md:sticky md:top-0 md:h-dvh md:border-r">
        <div className="mb-5 flex items-center gap-3">
          <Logo />
          <div>
            <p className="text-xl font-semibold tracking-tight">mosaico</p>
            <p className="text-xs text-zinc-500">Studio</p>
          </div>
        </div>
        <Navigation search={search} onChange={onChange} />
      </aside>
      <main className="min-w-0 space-y-5 px-5 pb-28 md:p-8">
        <header className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              {section?.label}
            </h1>
            <span className="rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-400">
              Preview
            </span>
          </div>
          <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-zinc-900 px-3">
            <Search className="size-4 text-zinc-500" />
            {search.section === "relay" ? (
              <div className="min-w-0 flex-1">
                <QueryEditor
                  label="Pesquisa global"
                  value={search.q}
                  onChange={(q) => onChange({ q })}
                />
              </div>
            ) : (
              <input
                aria-label="Pesquisa global"
                placeholder="Buscar no Mosaico"
                value={search.q}
                onChange={(event) => onChange({ q: event.target.value })}
                className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            )}
            {search.q && (
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Limpar pesquisa"
                onClick={() => onChange({ q: "" })}
              >
                <X />
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Plataformas">
            {platforms.map(({ id, label }) => (
              <Button
                key={id}
                variant={search.platform === id ? "secondary" : "outline"}
                aria-pressed={search.platform === id}
                onClick={() => onChange({ platform: id })}
                className="rounded-full"
              >
                {label}
              </Button>
            ))}
          </div>
        </header>
        {search.section === "relay" ? (
          <RelayStudio
            section={search.relayTab}
            offset={search.relayOffset}
            status={search.relayStatus}
            destination={search.relayDestination}
            onChange={onChange}
          />
        ) : search.section === "lists" || search.section === "profiles" ? (
          <ListManager
            key={search.list}
            query={search.q}
            listSelection={search.list}
            onSelectionChange={(list) => onChange({ list })}
          />
        ) : search.section === "home" && !search.q ? (
          children
        ) : (
          <section className="rounded-3xl border border-white/10 bg-zinc-900/50 p-8 text-center">
            <p className="font-medium">
              {search.q ? "Pesquisa" : section?.label}
            </p>
            <p className="mt-2 text-sm text-zinc-400">
              A conexão com a API de dados ainda não está disponível.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
