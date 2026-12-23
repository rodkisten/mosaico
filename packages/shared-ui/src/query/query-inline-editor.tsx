import { useLayoutEffect, useRef, type ReactNode } from "react";

export type QueryInlineRenderer = (token: {
  start: number;
  end: number;
  value: string;
}) => ReactNode | undefined;

export function QueryInlineEditor({ children }: { children: ReactNode }) {
  const root = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const focus = () => {
      const input = root.current?.querySelector("input");

      if (!input) return;

      input.focus({ preventScroll: true });
    };

    focus();

    const frame = requestAnimationFrame(focus);

    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <span
      ref={root}
      data-query-inline-editor=""
      className="inline-flex min-w-24 max-w-full items-center gap-1 rounded-md border border-ring bg-background px-1.5 ring-1 ring-ring/20"
    >
      {children}
    </span>
  );
}
