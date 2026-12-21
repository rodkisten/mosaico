"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { PublicationPreview } from "./publication-preview";
import { relayMediaRequest } from "./relay-media-request";

type RecordValue = Record<string, unknown>;

function asRecord(value: unknown): RecordValue | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordValue)
    : null;
}

function firstString(...values: unknown[]): string | undefined {
  return values.find(
    (value): value is string => typeof value === "string" && value.length > 0,
  );
}

function safeUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : undefined;
  } catch {
    return undefined;
  }
}

function mediaKind(value: unknown, url?: string): "video" | "photo" | null {
  if (value === "video" || value === "gif" || value === "animated_gif") {
    return "video";
  }
  if (value === "photo" || value === "image") return "photo";
  if (url && /\.(mp4|m3u8)(?:[?#]|$)/i.test(url)) return "video";
  if (url && /\.(jpe?g|png|webp|avif)(?:[?#]|$)/i.test(url)) return "photo";
  return null;
}

function fallbackMedia(
  media: RecordValue,
  metadata: RecordValue | null,
): RecordValue[] {
  const src = safeUrl(media.resolvedMediaUrl);
  const type = mediaKind(media.mediaType, src);
  return src && type
    ? [
        {
          media_url: src,
          type,
          thumbnail_url: safeUrl(
            metadata?.socialThumbnailUrl ??
              media.thumbnailUrl ??
              metadata?.thumbnailUrl ??
              metadata?.thumbnail_url ??
              metadata?.poster ??
              metadata?.previewImageUrl,
          ),
        },
      ]
    : [];
}

function mediaEntries(media: RecordValue): RecordValue[] {
  const metadata = asRecord(media.metadata);
  const candidates = [metadata?.media, metadata?.attachments, metadata?.items];
  const items: RecordValue[] = [];
  for (const candidate of candidates) {
    if (!Array.isArray(candidate)) continue;
    for (const value of candidate) {
      const entry = asRecord(value);
      if (entry) items.push(entry);
    }
  }
  const normalized = items.flatMap((entry) => {
    const src = safeUrl(
      entry.resolvedMediaUrl ??
        entry.media_url ??
        entry.mediaUrl ??
        entry.video_url ??
        entry.url,
    );
    if (!src) return [];
    const type = mediaKind(
      entry.mediaType ?? entry.media_type ?? entry.type,
      src,
    );
    if (!type) return [];
    return [
      {
        media_url: src,
        type,
        thumbnail_url: safeUrl(
          entry.thumbnailUrl ??
            entry.thumbnail_url ??
            entry.thumbnail ??
            entry.poster,
        ),
      },
    ];
  });
  if (normalized.length) return normalized;
  return fallbackMedia(media, metadata);
}

function enrich(
  item: RecordValue,
  stored: RecordValue | undefined,
): RecordValue {
  if (!stored) return item;
  const metadata = asRecord(stored.metadata);
  const media = mediaEntries(stored);
  return {
    ...item,
    caption: firstString(stored.caption, item.caption, item.text),
    canonical_url: firstString(
      stored.canonicalUrl,
      stored.pageUrl,
      item.canonical_url,
      item.url,
    ),
    media: media.length ? media : item.media,
    media_count: stored.mediaCount,
    media_type: stored.mediaType,
    metadata,
  };
}

export function RelayMediaPreview({ item }: { item: RecordValue }) {
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const url = firstString(item.canonical_url, item.url);
  const tweet = url?.match(
    /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/(?:[^/]+\/status|i\/web\/status)\/(\d+)/,
  )?.[1];
  const key = firstString(
    item.media_key,
    item.key,
    tweet ? "twitter:" + tweet : undefined,
  );
  const canFetch = !!key && /^[A-Za-z0-9_:.-]{1,220}$/.test(key);

  useEffect(() => {
    if (!canFetch || !container.current) return;
    if (typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "360px 0px" },
    );
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [canFetch]);

  const query = useQuery({
    queryKey: ["relay", "media", key],
    queryFn: async () => {
      const result = await relayMediaRequest({ data: { key: key! } });
      return result ? (JSON.parse(result) as RecordValue) : null;
    },
    enabled: canFetch && visible,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    retry: 1,
  });
  const stored = asRecord(asRecord(query.data)?.media) ?? undefined;
  const hydrated = enrich(item, stored);

  return (
    <div ref={container} className="space-y-2">
      {canFetch && !visible && (
        <button
          type="button"
          className="text-xs text-muted-foreground underline underline-offset-2"
          onClick={() => setVisible(true)}
        >
          Carregar publicação
        </button>
      )}
      {query.isPending && visible && (
        <p role="status" className="text-xs text-zinc-400">
          Carregando conteúdo da publicação…
        </p>
      )}
      {query.isError && (
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span>Não foi possível carregar o conteúdo.</span>
          <button
            type="button"
            className="underline underline-offset-2"
            onClick={() => void query.refetch()}
          >
            Tentar novamente
          </button>
        </div>
      )}
      {query.isSuccess && !stored && (
        <p className="text-xs text-zinc-500">
          Publicação ainda não encontrada no histórico do Relay.
        </p>
      )}
      <PublicationPreview item={hydrated} />
    </div>
  );
}
