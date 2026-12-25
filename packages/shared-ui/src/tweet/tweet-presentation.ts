export type TweetPresentation = {
  original: string;
  body: string;
  hashtags: string[];
};

const tokenPattern =
  /(?:https?:\/\/|www\.)[^\s]+|(?<![\p{L}\p{M}\p{N}_#])#[\p{L}\p{M}\p{N}_]+/giu;

function compactWhitespace(value: string): string {
  return value.replace(/\s+/gu, " ").trim();
}

export function presentTweet(original: string): TweetPresentation {
  const hashtags: string[] = [];
  const seen = new Set<string>();

  const body = original.replace(tokenPattern, (token) => {
    if (!token.startsWith("#")) return token;

    const key = token.normalize("NFKC").toLowerCase();

    if (!seen.has(key)) {
      seen.add(key);
      hashtags.push(token);
    }

    return "";
  });

  return {
    original,
    body: compactWhitespace(body),
    hashtags,
  };
}
