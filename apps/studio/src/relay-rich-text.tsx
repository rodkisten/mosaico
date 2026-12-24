"use client";
import { RelaySmartLink } from "./relay-smart-link";
type Platform = "x" | "instagram";
const tokenPattern =
  /(https?:\/\/[^\s<>"']+|@[A-Za-z0-9_]{1,30}|#[\p{L}\p{N}_]+)/gu;
export function RelayRichText({
  text,
  platform = "x",
}: {
  text: string;
  platform?: Platform;
}) {
  const parts = text
    .replace(/\r\n?/g, "\n")
    .replace(/\n[ \t]*\n(?:[ \t]*\n)*/g, "\n")
    .split(tokenPattern);

  const groups: Array<
    { kind: "text"; value: string } | { kind: "hashtags"; values: string[] }
  > = [];

  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];

    if (!part) continue;

    if (/^#[\p{L}\p{N}_]+$/u.test(part)) {
      const values = [part];

      while (
        index + 2 < parts.length &&
        /^\s*$/.test(parts[index + 1]) &&
        /^#[\p{L}\p{N}_]+$/u.test(parts[index + 2])
      ) {
        values.push(parts[index + 2]);
        index += 2;
      }

      groups.push({ kind: "hashtags", values });
    } else {
      groups.push({ kind: "text", value: part });
    }
  }

  return (
    <>
      {groups.map((group, index) =>
        group.kind === "hashtags" ? (
          <span
            key={index}
            className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 align-baseline"
            aria-label="Hashtags"
          >
            {group.values.map((value, position) => (
              <RelaySmartLink
                key={position}
                value={value}
                platform={platform}
              />
            ))}
          </span>
        ) : /^(?:https?:\/\/|@)/.test(group.value) ? (
          <RelaySmartLink key={index} value={group.value} platform={platform} />
        ) : (
          <span key={index}>{group.value}</span>
        ),
      )}
    </>
  );
}
