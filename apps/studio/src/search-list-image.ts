export type StudioListImage = {
  image_url?: string | null;
  avatarUrl?: string | null;
  avatar_url?: string | null;
};

export function validStudioListImage(value: unknown): value is string {
  if (typeof value !== "string") {
    return false;
  }

  if (!value.startsWith("https://")) {
    return false;
  }

  try {
    const url = new URL(value);

    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function resolveStudioListImage(
  list?: StudioListImage,
): string | undefined {
  return [list?.image_url, list?.avatarUrl, list?.avatar_url].find(
    validStudioListImage,
  );
}
