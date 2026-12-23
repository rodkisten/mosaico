export function normalizePresentation(input) {
  if (!input || typeof input !== "object") {
    throw new Error("PRESENTATION_INVALID");
  }

  const {
    mediaType,
    caption = "",
    parseMode = null,
    width = null,
    height = null,
    duration = null,
  } = input;

  if (!["video", "audio", "document"].includes(mediaType)) {
    throw new Error("MEDIA_TYPE_INVALID");
  }

  if (typeof caption !== "string" || Buffer.byteLength(caption) > 8192) {
    throw new Error("CAPTION_INVALID");
  }

  if (![null, "HTML", "Markdown", "MarkdownV2"].includes(parseMode)) {
    throw new Error("PARSE_MODE_INVALID");
  }

  if (
    mediaType === "video" &&
    (!Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < 1 ||
      height < 1 ||
      width > 16384 ||
      height > 16384)
  ) {
    throw new Error("VIDEO_GEOMETRY_INVALID");
  }

  if (
    duration !== null &&
    (!Number.isSafeInteger(duration) || duration < 0 || duration > 86400)
  ) {
    throw new Error("DURATION_INVALID");
  }

  return {
    mediaType,
    caption,
    parseMode,
    width: mediaType === "video" ? width : null,
    height: mediaType === "video" ? height : null,
    duration,
  };
}
