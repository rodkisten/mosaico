import { PREFIX } from '../config/search.js';
import { parseLocalDirectives } from '../feeds/local-rules.js';
import { getDeckState } from '../state/deck.js';
export { QueryEngine, compileQuery } from './compiler-core.js';

export function hrefFor(query, sort = "live") {
  const u = new URL("/search", location.origin);
  const parts = parseLocalDirectives(query);
  u.searchParams.set("q", parts.native);
  // Temporary searches retain their local rules across the immediate X navigation.
  try {
    sessionStorage.setItem(
      PREFIX + "active-local:" + (getDeckState().account || "guest"),
      JSON.stringify({
        query: parts.native,
        full: query,
        at: Date.now(),
      }),
    );
  } catch (_) {}
  u.searchParams.set("src", "typed_query");
  if (sort !== "top") {
    u.searchParams.set("f", sort);
  }
  return u.href;
}
