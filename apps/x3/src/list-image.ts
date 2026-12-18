export function validListImage(value: unknown): value is string {
  if (typeof value !== "string") return false;

  try {
    const url = new URL(value);

    return (
      url.origin === "https://pbs.twimg.com" &&
      !url.username &&
      !url.password &&
      /^\/(list_banner_img|media)\//.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function findListImage(root: unknown): string | undefined {
  const queue = [root];

  for (let i = 0; i < queue.length && i < 100; i++) {
    const value = queue[i];

    if (validListImage(value)) return value;

    if (value && typeof value === "object") {
      for (const child of Object.values(value)) {
        if (queue.length < 100) queue.push(child);
      }
    }
  }
}
