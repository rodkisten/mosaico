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
  const parts = text.split(tokenPattern);
  return (
    <>
      {parts.map((part, index) =>
        /^(?:https?:\/\/|@|#)/.test(part) ? (
          <RelaySmartLink key={index} value={part} platform={platform} />
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}
