"use client";

import { useRef, useState } from "react";
import { ExternalLink } from "lucide-react";

export function RelayVideoPlayer({
  src,
  poster,
}: {
  src: string;
  poster?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);

  return (
    <div className="space-y-2">
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        controls
        playsInline
        preload="metadata"
        className="aspect-video w-full rounded-xl bg-black object-contain"
        onPlay={() => {
          document.querySelectorAll("video").forEach((other) => {
            if (other !== videoRef.current) other.pause();
          });
        }}
        onError={() => setFailed(true)}
        onLoadedMetadata={() => setFailed(false)}
      >
        Seu navegador não oferece suporte a este vídeo.
      </video>
      {failed && (
        <div role="alert" className="space-y-1 text-xs text-muted-foreground">
          <p>
            Não foi possível reproduzir esta mídia. A URL pode ter expirado ou o
            formato pode não ser compatível.
          </p>
          <a
            href={src}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 underline underline-offset-2"
          >
            <ExternalLink className="size-3" /> Abrir arquivo de vídeo
          </a>
        </div>
      )}
    </div>
  );
}
