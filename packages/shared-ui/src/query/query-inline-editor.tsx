import type { QueryPopoverUI } from "./query-popover-contract";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export type QueryInlineRenderer = (token: {
  start: number;
  end: number;
  value: string;
}) => ReactNode | undefined;

export function QueryInlineEditor({
  children,
  suggestions,
  popover,
  actions,
}: {
  children: ReactNode;
  suggestions?: ReactNode;
  popover: QueryPopoverUI;
  actions?: ReactNode;
}) {
  const root = useRef<HTMLSpanElement>(null);
  const anchor = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const focus = () => {
      const input = root.current?.querySelector("input");

      if (!input) return;

      input.focus({ preventScroll: true });
    };

    focus();

    let secondFrame = 0;

    const frame = requestAnimationFrame(() => {
      focus();
      secondFrame = requestAnimationFrame(focus);
    });

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(secondFrame);
    };
  }, []);

  return (
    <span
      ref={root}
      data-query-inline-editor=""
      className="inline-flex w-fit min-w-0 max-w-full flex-col gap-1 self-start"
    >
      <span
        ref={anchor}
        className="flex min-w-0 items-center gap-0.5 rounded-lg border border-ring bg-background px-1 ring-1 ring-ring/20"
      >
        {children}
        {actions}
      </span>
      {suggestions && (
        <popover.Root open={true} modal={false}>
          <popover.Content
            anchor={anchor}
            align="start"
            side="bottom"
            sideOffset={6}
            initialFocus={false}
            finalFocus={false}
            positionerClassName="z-[10003]!"
            className="w-72 max-w-[min(calc(100vw-16px),var(--available-width))] max-h-(--available-height) gap-0 overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover p-1 shadow-lg"
          >
            <div
              data-query-inline-suggestions=""
              className="flex min-w-0 flex-col gap-1"
            >
              {suggestions}
            </div>
          </popover.Content>
        </popover.Root>
      )}
    </span>
  );
}
