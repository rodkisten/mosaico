const prefix = "msc_v1_";

export function validCredential(value: unknown): value is string {
  return typeof value === "string" && /^msc_v1_[a-f0-9]{64}$/.test(value);
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

export function generateCredential(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return prefix + hex(bytes);
}

export async function credentialHash(credential: string): Promise<string> {
  if (!validCredential(credential)) {
    throw Error("INVALID_CREDENTIAL");
  }

  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(credential),
  );

  return hex(new Uint8Array(digest));
}

export function bearerCredential(
  authorization: string | undefined,
): string | null {
  if (!authorization?.startsWith("Bearer ")) return null;

  const credential = authorization.slice(7);

  return validCredential(credential) ? credential : null;
}
