"use client";

import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  LayoutGrid,
  List,
  Users,
  Clock,
  Bookmark,
  Settings,
  Send,
} from "lucide-react";
import type { ShellProps } from "./studio-shell";

export const navigation = [
  { id: "home", label: "Início", icon: LayoutGrid },
  { id: "lists", label: "Listas", icon: List },
  { id: "profiles", label: "Perfis", icon: Users },
  { id: "recent", label: "Recentes", icon: Clock },
  { id: "collections", label: "Coleções", icon: Bookmark },
  { id: "relay", label: "Relay", icon: Send },
  { id: "settings", label: "Ajustes", icon: Settings },
] as const;

export function Navigation({
  search,
  onChange,
}: Pick<ShellProps, "search" | "onChange">) {
  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-2 bottom-2 z-30 flex justify-around gap-1 rounded-[2rem] border border-white/10 bg-zinc-900/85 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-xl backdrop-blur-xl md:static md:flex-col md:rounded-none md:border-0 md:bg-transparent md:p-0 md:shadow-none"
    >
      {navigation.map(({ id, label, icon: Icon }) => (
        <Button
          key={id}
          variant={search.section === id ? "secondary" : "ghost"}
          aria-current={search.section === id ? "page" : undefined}
          onClick={() => onChange({ section: id })}
          className="h-auto min-w-0 flex-1 flex-col gap-1 rounded-2xl px-1 py-2 text-[10px] md:flex-row md:justify-start md:px-3 md:text-sm"
        >
          <Icon className="size-5" />
          {label}
        </Button>
      ))}
      <Link
        to="/search"
        search={{ input: search.q }}
        className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1 py-2 text-[10px] hover:bg-muted md:flex-row md:justify-start md:px-3 md:text-sm"
      >
        <Search className="size-5" />
        Pesquisa
      </Link>
    </nav>
  );
}
