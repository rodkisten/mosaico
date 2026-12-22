"use client";

import { useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { RelayItem } from "./relay-item";
import { display, type Change, type RelayTab } from "./relay-view-types";

type RelayRecord = Record<string, unknown>;

export function VirtualRelayItems({
  items,
  section,
  stats,
  onChange,
}: {
  items: RelayRecord[];
  section: RelayTab;
  stats: RelayRecord | null;
  onChange: Change;
}) {
  const parentRef = useRef<HTMLDivElement>(null);
  // TanStack Virtual owns mutable measurement functions; this component is not memoized.
  // eslint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 260,
    overscan: 3,
    getItemKey: (index) =>
      display(
        items[index]?.id ?? items[index]?.media_key ?? items[index]?.key,
      ) +
      ":" +
      index,
  });
  return (
    <div
      ref={parentRef}
      role="region"
      aria-label="Publicações do Relay"
      tabIndex={0}
      className="max-h-[min(72dvh,900px)] min-h-0 overflow-y-auto overscroll-contain rounded-xl [scrollbar-gutter:stable]"
    >
      <div
        className="relative w-full"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualizer.getVirtualItems().map((row) => (
          <div
            key={row.key}
            data-index={row.index}
            ref={virtualizer.measureElement}
            className="absolute left-0 top-0 w-full pb-2"
            style={{ transform: `translateY(${row.start}px)` }}
          >
            <RelayItem
              item={items[row.index]}
              section={section}
              stats={stats}
              onChange={onChange}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
