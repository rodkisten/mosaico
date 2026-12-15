"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  LayoutGrid, List, Users, Clock, Bookmark, Settings, Search, X,
} from "lucide-react";

const navigation = [
  { id: "home", label: "Início", icon: LayoutGrid },
  { id: "lists", label: "Listas", icon: List },
  { id: "profiles", label: "Perfis", icon: Users },
  { id: "recent", label: "Recentes", icon: Clock },
  { id: "collections", label: "Coleções", icon: Bookmark },
  { id: "settings", label: "Ajustes", icon: Settings },
] as const;

const platforms = [
  { id: "all", label: "Todas" },
  { id: "x", label: "X" },
  { id: "instagram", label: "Instagram" },
] as const;

type SearchState = {
  section: (typeof navigation)[number]["id"];
  platform: (typeof platforms)[number]["id"];
  q: string;
};

type ShellProps = {
  search: SearchState;
  onChange: (patch: Partial<SearchState>) => void;
  children: ReactNode;
};

function Logo() {
  return (
    <span className="grid size-8 grid-cols-3 gap-0.5" aria-hidden="true">
      {["bg-violet-300", "bg-indigo-400", "bg-blue-400", "bg-pink-300", "bg-zinc-100", "bg-cyan-300", "bg-rose-300", "bg-orange-300", "bg-green-300"].map((color) => (
        <span key={color} className={`rounded-[35%] ${color}`} />
      ))}
    </span>
  );
}

function Navigation({ search, onChange }: Pick<ShellProps, "search" | "onChange">) {
  return (
    <nav aria-label="Navegação principal" className="fixed inset-x-2 bottom-2 z-30 flex justify-around gap-1 rounded-[2rem] border border-white/10 bg-zinc-900/85 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-xl backdrop-blur-xl md:static md:flex-col md:rounded-none md:border-0 md:bg-transparent md:p-0 md:shadow-none">
      {navigation.map(({ id, label, icon: Icon }) => (
        <Button key={id} variant={search.section === id ? "secondary" : "ghost"} aria-current={search.section === id ? "page" : undefined} onClick={() => onChange({ section: id })} className="h-auto min-w-0 flex-1 flex-col gap-1 rounded-2xl px-1 py-2 text-[10px] md:flex-row md:justify-start md:px-3 md:text-sm">
          <Icon className="size-5" />
          {label}
        </Button>
      ))}
    </nav>
  );
}

export function StudioShell({ search, onChange, children }: ShellProps) {
  const section = navigation.find((item) => item.id === search.section);
  return (
    <div className="mx-auto min-h-dvh max-w-7xl md:grid md:grid-cols-[220px_1fr]">
      <aside className="border-white/10 px-5 py-5 md:sticky md:top-0 md:h-dvh md:border-r">
        <div className="mb-5 flex items-center gap-3">
          <Logo />
          <div><p className="text-xl font-semibold tracking-tight">mosaico</p><p className="text-xs text-zinc-500">Studio</p></div>
        </div>
        <Navigation search={search} onChange={onChange} />
      </aside>
      <main className="min-w-0 space-y-5 px-5 pb-28 md:p-8">
        <header className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{section?.label}</h1>
            <span className="rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-400">Preview</span>
          </div>
          <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-zinc-900 px-3">
            <Search className="size-4 text-zinc-500" />
            <input aria-label="Pesquisa global" placeholder="Buscar no Mosaico" value={search.q} onChange={(event) => onChange({ q: event.target.value })} className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none" />
            {search.q && <Button size="icon-sm" variant="ghost" aria-label="Limpar pesquisa" onClick={() => onChange({ q: "" })}><X /></Button>}
          </div>
          <div className="flex flex-wrap gap-2" aria-label="Plataformas">
            {platforms.map(({ id, label }) => <Button key={id} variant={search.platform === id ? "secondary" : "outline"} aria-pressed={search.platform === id} onClick={() => onChange({ platform: id })} className="rounded-full">{label}</Button>)}
          </div>
        </header>
        {search.section === "home" && !search.q ? children : (
          <section className="rounded-3xl border border-white/10 bg-zinc-900/50 p-8 text-center">
            <p className="font-medium">{search.q ? "Pesquisa" : section?.label}</p>
            <p className="mt-2 text-sm text-zinc-400">A conexão com a API de dados ainda não está disponível.</p>
          </section>
        )}
      </main>
    </div>
  );
}
