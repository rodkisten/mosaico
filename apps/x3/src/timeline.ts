import { buildXSearchDestination } from "../../../packages/shared-ui/src/navigation/x-destination.ts";
export type TimelineFilters = {
  video: boolean;
  reposts: boolean;
  replies: boolean;
  latest: boolean;
};

export const DEFAULT_TIMELINE: TimelineFilters = {
  video: true,
  reposts: false,
  replies: false,
  latest: true,
};

export function timelineQuery(
  id: string,
  filters: TimelineFilters = DEFAULT_TIMELINE,
) {
  if (!/^[0-9]+$/.test(id)) throw Error("Lista inválida");

  return [
    "list:" + id,
    filters.video && "filter:native_video",
    !filters.reposts && "-filter:retweets",
    !filters.replies && "-filter:replies",
  ]
    .filter(Boolean)
    .join(" ");
}

export function timelineUrl(
  id: string,
  filters: TimelineFilters = DEFAULT_TIMELINE,
) {
  const params = new URLSearchParams({
    q: timelineQuery(id, filters),
    src: "typed_query",
  });

  if (filters.latest) params.set("f", "live");

  return "/search?" + params.toString();
}

export function timelineDeepLink(
  id: string,
  filters: TimelineFilters = DEFAULT_TIMELINE,
) {
  return buildXSearchDestination(timelineQuery(id, filters), filters.latest)
    .app;
}

export function normalizeTimeline(value: unknown): TimelineFilters {
  const input =
    value && typeof value === "object"
      ? (value as Partial<TimelineFilters>)
      : {};

  return {
    video: typeof input.video === "boolean" ? input.video : true,
    reposts: typeof input.reposts === "boolean" ? input.reposts : false,
    replies: typeof input.replies === "boolean" ? input.replies : false,
    latest: typeof input.latest === "boolean" ? input.latest : true,
  };
}
