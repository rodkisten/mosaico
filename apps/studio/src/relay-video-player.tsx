"use client";

import { useEffect, useRef } from "react";
import "video.js/dist/video-js.css";

export function RelayVideoPlayer({
  src,
  poster,
}: {
  src: string;
  poster?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;
    void import("video.js").then(({ default: videojs }) => {
      if (cancelled || !host.current) return;
      const element = document.createElement("video");
      element.classList.add("video-js", "vjs-big-play-centered");
      host.current.append(element);
      const player = videojs(element, {
        controls: true,
        autoplay: false,
        preload: "none",
        playsinline: true,
        fluid: true,
        poster,
        sources: [
          {
            src,
            type: new URL(src).pathname.endsWith(".m3u8")
              ? "application/x-mpegURL"
              : "video/mp4",
          },
        ],
      }) as unknown as {
        on(event: "play", callback: () => void): void;
        dispose(): void;
      };
      player.on("play", () => {
        for (const other of document.querySelectorAll("video")) {
          if (other !== element) other.pause();
        }
      });
      dispose = () => player.dispose();
    });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [src, poster]);
  return <div data-vjs-player ref={host} />;
}
