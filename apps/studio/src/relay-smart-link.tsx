"use client";

import { ExternalLink, Search, Smartphone } from "lucide-react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { appendRelayHashtag, isRelayHashtag } from "./relay-query-hashtag";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { resolveXDestination } from "../../../packages/shared-ui/src/navigation/x-destination";

type Platform = "x" | "instagram";

function safeHttp(value: string) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function destination(value: string, platform: Platform) {
  const raw = value.replace(/[.,!?;:]+$/, "");
  if (platform === "x") {
    const target = resolveXDestination(raw);
    if (target) return target;
    if (raw.startsWith("@") || raw.startsWith("#")) {
      return null;
    }
  }
  if (raw.startsWith("@")) {
    const name = raw.slice(1);
    return platform === "instagram"
      ? {
          web: `https://www.instagram.com/${name}/`,
          app: `instagram://user?username=${encodeURIComponent(name)}`,
        }
      : {
          web: `https://x.com/${name}`,
          app: `twitter://user?screen_name=${encodeURIComponent(name)}`,
        };
  }
  if (raw.startsWith("#")) {
    const name = raw.slice(1);
    return platform === "instagram"
      ? {
          web: `https://www.instagram.com/explore/tags/${encodeURIComponent(name)}/`,
          app: `instagram://tag?name=${encodeURIComponent(name)}`,
        }
      : {
          web: `https://x.com/search?q=${encodeURIComponent(raw)}`,
          app: `twitter://search?query=${encodeURIComponent(raw)}`,
        };
  }
  const web = safeHttp(raw);
  if (!web) return null;
  const url = new URL(web);
  if (
    [
      "x.com",
      "www.x.com",
      "mobile.x.com",
      "twitter.com",
      "www.twitter.com",
      "mobile.twitter.com",
    ].includes(url.hostname)
  ) {
    return resolveXDestination(raw);
  }
  if (["instagram.com", "www.instagram.com"].includes(url.hostname)) {
    const profile = url.pathname.match(/^\/([A-Za-z0-9_.]+)\/?$/)?.[1];
    return {
      web,
      app: profile
        ? `instagram://user?username=${encodeURIComponent(profile)}`
        : null,
    };
  }
  return { web, app: null };
}

export function RelaySmartLink({
  value,
  platform = "x",
  label,
}: {
  value: string;
  platform?: Platform;
  label?: string;
}) {
  const navigate = useNavigate({ from: "/" });
  const query = useSearch({
    from: "/",
    select: (search) => search.q,
  });
  const target = destination(value, platform);
  if (!target) return <span>{label ?? value}</span>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        aria-label={`Opções para ${label ?? value}`}
        className="inline max-w-full cursor-pointer break-all text-sky-400 underline decoration-sky-400/40 underline-offset-2 hover:text-sky-300"
      >
        {label ?? value}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        {platform === "x" && isRelayHashtag(value) && (
          <DropdownMenuItem
            onClick={() =>
              void navigate({
                search: (previous) => ({
                  ...previous,
                  q: appendRelayHashtag(previous.q ?? query, value),
                }),
                replace: true,
              })
            }
          >
            <Search className="size-4" />
            Adicionar à pesquisa
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onClick={() =>
            window.open(target.web, "_blank", "noopener,noreferrer")
          }
        >
          <ExternalLink className="size-4" /> Abrir na web
        </DropdownMenuItem>
        {target.app && (
          <DropdownMenuItem
            onClick={() => {
              window.location.href = target.app!;
            }}
          >
            <Smartphone className="size-4" /> Abrir no app
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
