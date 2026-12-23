import { useLayoutEffect, useRef, type ReactNode } from "react";

export type QueryInlineRenderer = (token: {
  start: number;
  end: number;
  value: string;
}) => ReactNode | undefined;

export function QueryInlineEditor({
  children,
  suggestions,
  actions,
}: {
  children: ReactNode;
  suggestions?: ReactNode;
  actions?: ReactNode;
}) {
  const root = useRef<HTMLSpanElement>(null);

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
      className="inline-flex min-w-24 max-w-full flex-col gap-1"
    >
      <span className="flex min-w-0 items-center gap-1 rounded-md border border-ring bg-background px-1.5 ring-1 ring-ring/20">
        {children}
        {actions}
      </span>
      {suggestions && (
        <span
          data-query-inline-suggestions=""
          className="flex max-h-48 min-w-0 flex-col overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {suggestions}
        </span>
      )}
    </span>
  );
}
