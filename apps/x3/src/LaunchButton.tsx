import { List } from "lucide-react";
import type { CSSProperties } from "react";
import { useRef, useState } from "react";
import { storageKey } from "./channel";
import { createResilientStorage } from "../../../packages/shared-ui/src/storage/resilient-storage";
import {
  decodeLaunchPosition,
  isLaunchDrag,
  moveLaunchPosition,
  type LaunchPosition,
} from "./launch-position";

const storage = createResilientStorage();
const positionKey = "x3:launch-position:v1";

type Gesture = {
  pointer: number;
  x: number;
  y: number;
  origin: LaunchPosition;
  dragged: boolean;
};

export function LaunchButton({
  updateAvailable,
  onOpen,
  onOpenLists,
}: {
  updateAvailable: boolean;
  onOpen: () => void;
  onOpenLists?: () => void;
}) {
  const [position, setPosition] = useState(() =>
    decodeLaunchPosition(storage.read(storageKey(positionKey))),
  );
  const current = useRef(position);
  const gesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(false);

  return (
    <div
      data-x3-launch-region=""
      className="fixed pointer-events-none z-[1000] top-[calc(env(safe-area-inset-top,0px)+32px)] right-[calc(env(safe-area-inset-right,0px)+32px)] bottom-[calc(env(safe-area-inset-bottom,0px)+88px)] left-[calc(env(safe-area-inset-left,0px)+32px)]"
    >
      <button
        type="button"
        className="absolute pointer-events-auto left-[var(--x3-fab-x)] top-[var(--x3-fab-y)] -translate-x-1/2 -translate-y-1/2 inline-flex size-11 min-h-11 min-w-11 items-center justify-center gap-0.5 touch-none select-none rounded-full border border-[color:var(--x3-fg)]/20 bg-[var(--x3-bg)] text-[color:var(--x3-fg)] shadow-lg cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
        data-testid="x3-launch"
        aria-label={
          updateAvailable
            ? "X3 settings · atualização disponível"
            : "X3 settings"
        }
        style={
          {
            "--x3-fab-x": `${position.x * 100}%`,
            "--x3-fab-y": `${position.y * 100}%`,
          } as CSSProperties
        }
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;

          suppressClick.current = false;
          gesture.current = {
            pointer: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            origin: current.current,
            dragged: false,
          };

          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const active = gesture.current;
          if (!active || active.pointer !== event.pointerId) return;

          const dx = event.clientX - active.x;
          const dy = event.clientY - active.y;

          if (!active.dragged && !isLaunchDrag(dx, dy)) return;

          active.dragged = true;
          suppressClick.current = true;

          const bounds =
            event.currentTarget.parentElement?.getBoundingClientRect();

          if (!bounds) return;

          const next = moveLaunchPosition(
            active.origin,
            dx,
            dy,
            bounds.width,
            bounds.height,
          );

          current.current = next;
          setPosition(next);
        }}
        onPointerUp={(event) => {
          const active = gesture.current;
          if (!active || active.pointer !== event.pointerId) return;

          gesture.current = null;

          if (active.dragged) {
            storage.write(
              storageKey(positionKey),
              JSON.stringify(current.current),
            );
          }
        }}
        onPointerCancel={() => {
          const active = gesture.current;
          if (!active) return;

          gesture.current = null;
          current.current = active.origin;
          setPosition(active.origin);
          suppressClick.current = true;
        }}
        onLostPointerCapture={() => {
          const active = gesture.current;
          if (!active) return;

          gesture.current = null;
          current.current = active.origin;
          setPosition(active.origin);
          suppressClick.current = true;
        }}
        onClick={(event) => {
          if (event.detail !== 0 && suppressClick.current) {
            suppressClick.current = false;
            return;
          }

          onOpen();
        }}
      >
        <span className="text-sm font-bold">x3</span>
        {updateAvailable && <span className="ml-1 text-[#1d9bf0]">●</span>}
      </button>
      {onOpenLists && (
        <button
          type="button"
          aria-label="Abrir listas"
          title="Abrir listas"
          className="absolute pointer-events-auto left-[var(--x3-list-x)] top-[var(--x3-list-y)] -translate-x-1/2 -translate-y-1/2 grid size-11 place-items-center rounded-full border border-current/15 bg-[var(--x3-bg)] text-[color:var(--x3-fg)] shadow-md focus-visible:outline-2 focus-visible:outline-current"
          style={
            {
              "--x3-list-x": `calc(${position.x * 100}% + ${position.x > 0.5 ? -48 : 48}px)`,
              "--x3-list-y": `${position.y * 100}%`,
            } as CSSProperties
          }
          onClick={onOpenLists}
        >
          <List className="size-4" />
        </button>
      )}
    </div>
  );
}
