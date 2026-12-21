"use client";

import useEmblaCarousel from "embla-carousel-react";
import "photoswipe/style.css";
import { useEffect, useRef, useState } from "react";
import { RelayVideoPlayer } from "./relay-video-player";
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
  const text = item.text ?? item.caption ?? item.description;
  const original = https(item.canonical_url ?? item.url);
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
          <div
            ref={ref}
            className="touch-pan-y overflow-hidden rounded-xl bg-black"
          >
            <div className="flex">
              {media.map((entry, i) => (
                <div key={entry.src + i} className="min-w-0 flex-[0_0_100%]">
                  {entry.video ? (
                    i === index && playing ? (
                      <RelayVideoPlayer src={entry.src} poster={entry.poster} />
                    ) : (
                      <button
                        type="button"
                        className="relative flex aspect-video w-full items-center justify-center"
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
                        <span className="relative rounded-full bg-black/70 px-4 py-3 text-white">
                          ▶ Reproduzir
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
          className="text-xs text-zinc-400 underline"
        >
          Abrir publicação original
        </a>
      )}
    </div>
  );
}
