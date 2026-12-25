import { cva } from "class-variance-authority";
import type { ReactNode } from "react";

const hashtagVariants = cva(
  "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1",
  {
    variants: {
      density: {
        compact: "text-xs leading-tight",
        default: "text-sm leading-normal",
      },
    },
    defaultVariants: {
      density: "default",
    },
  },
);

type TweetHashtagsProps = {
  hashtags: readonly string[];
  density?: "compact" | "default";
  renderHashtag: (hashtag: string) => ReactNode;
};

export function TweetHashtags({
  hashtags,
  density = "default",
  renderHashtag,
}: TweetHashtagsProps) {
  if (!hashtags.length) return null;

  return (
    <div
      role="group"
      aria-label="Hashtags da publicação"
      className={hashtagVariants({ density })}
    >
      {hashtags.map((hashtag) => (
        <span key={hashtag} className="min-w-0 break-all">
          {renderHashtag(hashtag)}
        </span>
      ))}
    </div>
  );
}
