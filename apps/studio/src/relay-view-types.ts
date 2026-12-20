import type { Section } from "./relay-request";
export type RelayTab = Exclude<Section, "channel-stats">;
export function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item) => item && typeof item === "object")
    : [];
}

export function display(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "—";
}

export function first(item: Record<string, unknown>, keys: string[]) {
  return keys.map((key) => item[key]).find((value) => value != null);
}
export type Change = (patch: {
  relayTab?: RelayTab;
  relayOffset?: number;
  relayStatus?: string;
  relayDestination?: string;
}) => void;
