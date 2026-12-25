type Entry = {
  action: string;
  timestamp: number;
};

export function createSocialConfirmation(windowMs = 1500, clock = Date.now) {
  const recent = new Map<string, Entry>();

  return {
    accept(
      account: string,
      family: string,
      target: string,
      action: string,
    ): boolean {
      const now = clock();

      for (const [key, entry] of recent) {
        if (now - entry.timestamp >= windowMs) {
          recent.delete(key);
        }
      }

      const key = JSON.stringify([account, family, target]);

      const previous = recent.get(key);

      if (previous?.action === action) {
        return false;
      }

      recent.set(key, {
        action,
        timestamp: now,
      });

      return true;
    },
  };
}

export function socialActionFamily(action: string) {
  switch (action) {
    case "like":
    case "unlike":
      return "like";
    case "retweet":
    case "unretweet":
      return "retweet";
    case "bookmark":
    case "unbookmark":
      return "bookmark";
    case "add-to-list":
    case "remove-from-list":
      return "membership";
    default:
      return action;
  }
}
