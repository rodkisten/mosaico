export function isRelayHashtag(value: string): boolean {
  return /^#[\p{L}\p{N}_]+$/u.test(value);
}

export function appendRelayHashtag(query: string, hashtag: string): string {
  if (!isRelayHashtag(hashtag)) return query;

  const existing = query.match(/#[\p{L}\p{N}_]+/gu) ?? [];
  const normalized = hashtag.toLowerCase();

  if (existing.some((term) => term.toLowerCase() === normalized)) {
    return query;
  }

  return [query.trim(), hashtag].filter(Boolean).join(" ");
}
