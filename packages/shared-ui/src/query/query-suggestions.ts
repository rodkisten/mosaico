export type QueryListOption = { id: string; name: string };

export function hashtags(query: string): string[] {
  return [
    ...new Set(
      (query.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((tag) => tag.toLowerCase()),
    ),
  ];
}

function suggestNativeTerms(
  draft: string,
  match: RegExpExecArray | null,
  nativeTerms: string[],
) {
  return !match && draft.trim()
    ? nativeTerms
        .filter(
          (term) =>
            term.toLowerCase().startsWith(draft.toLowerCase()) &&
            term !== draft,
        )
        .slice(0, 6)
    : [];
}

export function querySuggestions<T extends QueryListOption>(
  draft: string,
  value: string,
  lists: T[],
  favorites: readonly string[],
  history: string[],
) {
  const match = /^(-?)list:(.*)$/i.exec(draft);
  const nativeTerms = [
    "filter:native_video",
    "-filter:replies",
    "-filter:retweets",
    "from:",
    "-from:",
    "list:",
    "-list:",
    "min_faves:",
    "min_retweets:",
    "min_replies:",
    "since:",
    "until:",
    "OR",
    "AND",
  ];
  const hashtagMatch = /^(-?)#(.*)$/u.exec(draft);
  const existing = new Set(hashtags(value));
  const candidates = [...new Set([...history, ...favorites.flatMap(hashtags)])];
  const termSuggestions = hashtagMatch
    ? candidates
        .filter(
          (term) =>
            !existing.has(term) &&
            term.startsWith("#" + hashtagMatch[2].toLowerCase()),
        )
        .slice(0, 8)
        .map((term) => hashtagMatch[1] + term)
    : suggestNativeTerms(draft, match, [
        ...new Set([...favorites, ...nativeTerms]),
      ]);

  const suggestions = match
    ? lists
        .filter((list) =>
          (list.name + " " + list.id)
            .toLowerCase()
            .includes(match[2].toLowerCase()),
        )
        .slice(0, 8)
    : [];

  const options = match
    ? suggestions.map((list) => match[1] + "list:" + list.id)
    : termSuggestions;
  return { match, suggestions, termSuggestions, options };
}

export function hashtagList<L extends QueryListOption>(
  term: string,
  lists: readonly L[],
): L | undefined {
  const name = term.trim().replace(/^-?#/, "").toLowerCase();

  if (!name) return undefined;

  return lists.find(
    (list) => list.name.trim().replace(/^#/, "").toLowerCase() === name,
  );
}
