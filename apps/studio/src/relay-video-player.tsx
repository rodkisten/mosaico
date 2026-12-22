"use client";

import { useEffect, useRef, useState } from "react";
import { CirclePlay, ExternalLink, LoaderCircle } from "lucide-react";
import "video.js/dist/video-js.css";

type Player = {
  on(event: string, callback: () => void): void;
  dispose(): void;
  play(): Promise<void> | undefined;
};

export function RelayVideoPlayer({
  src,
  poster,
}: {
  src: string;
  poster?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let player: Player | undefined;
    const fail = () => {
      if (!cancelled) setPhase("error");
    };
    void import("video.js")
      .then(({ default: videojs }) => {
        if (cancelled || !host.current) return;
        const element = document.createElement("video-js");
        element.classList.add("video-js", "vjs-big-play-centered");
        host.current.append(element);
        player = videojs(element, {
          controls: true,
          autoplay: false,
          playsinline: true,
          preload: "auto",
          fluid: true,
          poster,
          sources: [
            {
              src,
              type: /\.m3u8(?:[?#]|$)/i.test(src)
                ? "application/x-mpegURL"
                : "video/mp4",
            },
          ],
        }) as unknown as Player;
        player.on("loadeddata", () => {
          if (!cancelled) setPhase("ready");
        });
        player.on("playing", () => {
          if (!cancelled) setPhase("ready");
        });
        player.on("error", fail);
        player.on("play", () => {
          document.querySelectorAll("video").forEach((video) => {
            if (!element.contains(video)) video.pause();
          });
        });
        void player.play()?.catch(() => {});
      })
      .catch(fail);
    const timeout = setTimeout(() => {
      if (!cancelled)
        setPhase((current) => (current === "loading" ? "error" : current));
    }, 20000);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      player?.dispose();
    };
  }, [active, src, poster]);

  return (
    <div className="space-y-2">
      <div className="relative aspect-video overflow-hidden rounded-xl bg-muted">
        {active && (
          <div data-vjs-player ref={host} className="absolute inset-0" />
        )}
        {(!active || phase !== "ready") && (
          <div className="absolute inset-0 grid place-items-center bg-muted">
            {poster && (
              <img
                src={poster}
                alt=""
                className="absolute inset-0 size-full object-contain"
                onError={(event) => {
                  event.currentTarget.hidden = true;
                }}
              />
            )}
            <button
              type="button"
              disabled={active && phase === "loading"}
              className="relative flex items-center gap-2 rounded-full bg-black/70 px-4 py-2 text-sm text-white"
              onClick={() => {
                if (active) {
                  setActive(false);
                  setPhase("loading");
                } else {
                  setPhase("loading");
                  setActive(true);
                }
              }}
            >
              {active && phase === "loading" ? (
                <LoaderCircle className="size-5 animate-spin" />
              ) : (
                <CirclePlay className="size-6" />
              )}
              {active
                ? phase === "error"
                  ? "Tentar novamente"
                  : "Carregando vídeo"
                : "Reproduzir"}
            </button>
          </div>
        )}
      </div>
      {active && phase === "error" && (
        <div role="alert" className="text-xs text-muted-foreground">
          Não foi possível carregar o vídeo.
          <a
            href={src}
            target="_blank"
            rel="noreferrer"
            className="ml-2 inline-flex items-center gap-1 underline"
          >
            <ExternalLink className="size-3" /> Abrir arquivo
          </a>
        </div>
      )}
    </div>
  );
}
