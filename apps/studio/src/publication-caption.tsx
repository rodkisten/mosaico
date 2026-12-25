"use client";

import { useState } from "react";
import { cva } from "class-variance-authority";
import { presentTweet } from "../../../packages/shared-ui/src/tweet/tweet-presentation";
import { TweetHashtags } from "../../../packages/shared-ui/src/tweet/tweet-hashtags";
import { RelayRichText } from "./relay-rich-text";
import { RelaySmartLink } from "./relay-smart-link";

const captionVariants = cva("min-w-0 break-words text-sm", {
  variants: {
    expanded: {
      true: "",
      false: "line-clamp-3",
    },
    platform: {
      x: "whitespace-normal",
      instagram: "whitespace-pre-wrap",
    },
  },
  defaultVariants: {
    expanded: false,
    platform: "x",
  },
});

type PublicationCaptionProps = {
  text: string;
  platform: "x" | "instagram";
};

export function PublicationCaption({
  text,
  platform,
}: PublicationCaptionProps) {
  const [expanded, setExpanded] = useState(false);

  const presentation =
    platform === "x" ? presentTweet(text) : { body: text, hashtags: [] };

  return (
    <div className="min-w-0 space-y-1.5">
      {presentation.body && (
        <p
          className={captionVariants({
            expanded,
            platform,
          })}
        >
          <RelayRichText text={presentation.body} platform={platform} />
        </p>
      )}

      {presentation.body.length > 120 && (
        <button
          type="button"
          aria-expanded={expanded}
          className="min-h-8 text-xs text-muted-foreground hover:text-foreground"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Ver menos" : "Ver mais"}
        </button>
      )}

      <TweetHashtags
        hashtags={presentation.hashtags}
        renderHashtag={(hashtag) => (
          <RelaySmartLink value={hashtag} platform={platform} />
        )}
      />
    </div>
  );
}
