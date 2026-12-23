import type { ComponentType, ReactNode, RefObject } from "react";

export type QueryPopoverUI = {
  Root: ComponentType<{
    open: boolean;
    modal?: boolean;
    children?: ReactNode;
  }>;
  Content: ComponentType<{
    anchor: RefObject<HTMLElement | null>;
    align?: "start";
    side?: "bottom";
    sideOffset?: number;
    initialFocus?: false;
    finalFocus?: false;
    positionerClassName?: string;
    className?: string;
    children?: ReactNode;
  }>;
};
