export interface ChannelIdentity {
  id: string;
  branch: string;
  stable: boolean;
  name: string;
  namespace: string;
  downloadUrl: string;
  updateUrl: string;
}

declare const __X3_IDENTITY__: ChannelIdentity;

export const identity: ChannelIdentity =
  typeof __X3_IDENTITY__ !== "undefined"
    ? __X3_IDENTITY__
    : {
        id: "stable",
        branch: "main",
        stable: true,
        name: "X3",
        namespace: "club.migos.x3",
        downloadUrl:
          "https://raw.githubusercontent.com/rodkisten/mosaico/main/apps/x3/x3.user.js",
        updateUrl:
          "https://raw.githubusercontent.com/rodkisten/mosaico/main/apps/x3/x3.meta.js",
      };

const selectionKey = "x3:active-channel:v1";
const parameter = "x3-channel";

export function validChannel(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 1024 &&
    value !== "x3-releases" &&
    (value === "main" || value.toLowerCase().includes("x3"))
  );
}

export function selectedChannel(): string {
  const url = new URL(location.href);
  const requested = url.searchParams.get(parameter);

  if (validChannel(requested)) {
    try {
      sessionStorage.setItem(selectionKey, requested);
    } catch {}

    return requested;
  }

  try {
    const saved = sessionStorage.getItem(selectionKey);

    return validChannel(saved) ? saved : "main";
  } catch {
    return "main";
  }
}

export function switchChannel(branch: string) {
  if (!validChannel(branch)) {
    throw new Error("Invalid X3 channel");
  }

  const url = new URL(location.href);

  url.searchParams.set(parameter, branch);

  try {
    sessionStorage.setItem(selectionKey, branch);
  } catch {}

  location.assign(url.href);
}

export function storageKey(key: string): string {
  return identity.stable ? key : `x3-channel:${identity.id}:${key}`;
}

export function databaseName(name: string): string {
  return identity.stable ? name : `${name}--${identity.id}`;
}

export function claimRuntime(): boolean {
  if (selectedChannel() !== identity.branch) {
    return false;
  }

  const root = document.documentElement;

  if (!root || root.hasAttribute("data-x3-runtime-owner")) {
    return false;
  }

  root.setAttribute("data-x3-runtime-owner", identity.branch);

  root.setAttribute("data-x3-channel-id", identity.id);

  return true;
}
