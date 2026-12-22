"use client";

import { useEffect, useRef, useState } from "react";
import { CirclePlay, ExternalLink, LoaderCircle } from "lucide-react";
import "video.js/dist/video-js.css";

type Player = {
  on(event: string, callback: () => void): void;
  dispose(): void;
  error(): { code?: number } | null;
  play(): Promise<void> | undefined;
};

function errorMessage(code?: number) {
  switch (code) {
    case 1:
      return "Reprodução interrompida.";
    case 2:
      return "Falha de rede ao carregar a mídia.";
    case 3:
      return "Não foi possível decodificar o vídeo.";
    case 4:
      return "Fonte indisponível ou formato não suportado.";
    default:
      return "Não foi possível inicializar o Video.js.";
  }
}

export function RelayVideoPlayer({
  src,
  poster,
}: {
  src: string;
  poster?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [detail, setDetail] = useState("");
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let player: Player | undefined;
    const fail = () => {
      if (!cancelled) {
        setDetail(errorMessage(player?.error()?.code));
        setPhase("error");
      }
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
        player.on("canplay", () => {
          if (!cancelled) setPhase("ready");
        });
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
  }, [active, src, poster, attempt]);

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
                setDetail("");
                setPhase("loading");
                setActive(true);
                setAttempt((value) => value + 1);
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
          {detail || "Tempo limite excedido ao carregar a mídia."}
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
