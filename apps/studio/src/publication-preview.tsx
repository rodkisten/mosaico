"use client";

import { CirclePlay, ExternalLink, Film } from "lucide-react";
import useEmblaCarousel from "embla-carousel-react";
import "photoswipe/style.css";
import { useEffect, useRef, useState } from "react";
import { RelayVideoPlayer } from "./relay-video-player";
import { AuthorAvatar } from "./relay-author-avatar";
import { records } from "./relay-view-types";

function https(value: unknown) {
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

function cleanCaption(raw: unknown) {
  const clean =
    typeof raw === "string"
      ? raw
          .replace(/<[^>]*>/g, "")
          .replace(/&amp;/g, "&")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&quot;/g, '"')
          .trim()
      : "";
  return clean;
}

function firstText(...values: unknown[]) {
  return values.find((value) => typeof value === "string" && value.trim());
}

function publicationText(item: Record<string, unknown>) {
  const metadata = item.metadata as Record<string, unknown> | null | undefined;
  const socialCaption =
    metadata?.socialResolvedCaption || metadata?.socialCaption;
  const raw = firstText(
    socialCaption,
    item.text,
    item.caption,
    item.description,
  );
  const clean = cleanCaption(raw);
  const storedAuthor = firstText(
    metadata?.socialAuthorName,
    metadata?.socialAuthor,
    metadata?.socialAuthorUsername,
  );
  const author =
    typeof storedAuthor === "string"
      ? storedAuthor
      : clean.match(/(?:^|\n)\s*(@[\w.]+)/)?.[1];
  const text = socialCaption
    ? clean
    : clean
        .replace(/^(?:X|Twitter|Instagram)\s*\n+/i, "")
        .replace(/^@[\w.]+\s*\n*/, "")
        .trim();
  return { author, text };
}

function publicationAvatar(item: Record<string, unknown>) {
  const metadata = item.metadata as Record<string, unknown> | null | undefined;
  return https(
    metadata?.socialAuthorAvatarUrl ??
      metadata?.socialAuthorProfileImageUrl ??
      metadata?.authorAvatarUrl ??
      metadata?.authorProfileImageUrl,
  );
}

export function PublicationPreview({
  item,
}: {
  item: Record<string, unknown>;
}) {
  const gallery = useRef<import("photoswipe").default | null>(null);
  useEffect(() => () => gallery.current?.destroy(), []);
  async function openPhoto(src: string, image: HTMLImageElement) {
    if (!image.naturalWidth || !image.naturalHeight) return;
    const { default: PhotoSwipe } = await import("photoswipe");
    if (!image.isConnected) return;
    gallery.current?.destroy();
    const instance = new PhotoSwipe({
      dataSource: [
        { src, width: image.naturalWidth, height: image.naturalHeight },
      ],
      index: 0,
      showHideAnimationType: "fade",
    });
    gallery.current = instance;
    instance.init();
  }
  const [ref, api] = useEmblaCarousel({ loop: false });
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [playing, setPlaying] = useState(false);
  const { author, text } = publicationText(item);
  const original = https(item.canonical_url ?? item.url);
  const avatar = publicationAvatar(item);
  const media = records(item.media ?? item.attachments).flatMap((entry) => {
    const src = https(entry.video_url ?? entry.media_url ?? entry.url);
    if (!src) return [];
    const video =
      entry.type === "video" ||
      entry.media_type === "video" ||
      /\.(mp4|m3u8)(\?|$)/i.test(src);
    return [{ src, video, poster: https(entry.thumbnail_url ?? entry.poster) }];
  });
  useEffect(() => {
    if (!api) return;
    const select = () => {
      setIndex(api.selectedScrollSnap());
      setPlaying(false);
    };
    api.on("select", select);
    return () => {
      api.off("select", select);
    };
  }, [api]);
  return (
    <div className="space-y-3">
      {author && (
        <div className="flex items-center gap-2">
          <AuthorAvatar avatar={avatar} />
          <span className="truncate text-sm font-medium">{author}</span>
        </div>
      )}
      {typeof text === "string" && text && (
        <div>
          <p
            className={
              expanded
                ? "whitespace-pre-wrap text-sm"
                : "line-clamp-3 whitespace-pre-wrap text-sm"
            }
          >
            {text}
          </p>
          {text.length > 120 && (
            <button
              type="button"
              className="text-xs text-zinc-400"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Ver menos" : "Ver mais"}
            </button>
          )}
        </div>
      )}
      {media.length > 0 && (
        <div className="space-y-2">
          <div ref={ref} className="touch-pan-y overflow-hidden rounded-xl">
            <div className="flex">
              {media.map((entry, i) => (
                <div key={entry.src + i} className="min-w-0 flex-[0_0_100%]">
                  {entry.video ? (
                    i === index && playing ? (
                      <RelayVideoPlayer src={entry.src} poster={entry.poster} />
                    ) : (
                      <button
                        type="button"
                        className={`relative flex w-full items-center justify-center gap-3 rounded-xl bg-zinc-800/60 ${entry.poster ? "aspect-video" : "min-h-16 px-3 py-3"}`}
                        onClick={() => setPlaying(true)}
                      >
                        {entry.poster && (
                          <img
                            src={entry.poster}
                            alt=""
                            loading="lazy"
                            className="absolute inset-0 size-full object-contain"
                          />
                        )}
                        <span className="relative flex items-center gap-2 text-sm font-medium text-white">
                          {entry.poster ? (
                            <CirclePlay className="size-10 drop-shadow-lg" />
                          ) : (
                            <>
                              <Film className="size-5 text-zinc-400" /> Vídeo{" "}
                              <CirclePlay className="size-6" />
                            </>
                          )}
                        </span>
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      className="block w-full"
                      onClick={(event) => {
                        const image = event.currentTarget.querySelector("img");
                        if (image) void openPhoto(entry.src, image);
                      }}
                    >
                      <img
                        src={entry.src}
                        alt={`Mídia ${i + 1}`}
                        loading="lazy"
                        decoding="async"
                        className="max-h-[65dvh] w-full object-contain"
                      />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
          {media.length > 1 && (
            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                disabled={index === 0}
                onClick={() => api?.scrollPrev()}
              >
                Anterior
              </button>
              <span>
                {index + 1} / {media.length}
              </span>
              <button
                type="button"
                disabled={index === media.length - 1}
                onClick={() => api?.scrollNext()}
              >
                Próxima
              </button>
            </div>
          )}
        </div>
      )}
      {original && (
        <a
          href={original}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
        >
          <ExternalLink className="size-3.5" /> Abrir original
        </a>
      )}
    </div>
  );
}
