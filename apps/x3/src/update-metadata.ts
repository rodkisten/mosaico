export interface UpdateMetadata {
  version: string;
  namespace: string;
}

export function isNewerVersion(remote: string, installed: string): boolean {
  const pattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

  if (!pattern.test(remote) || !pattern.test(installed)) {
    return false;
  }

  const a = remote.split(".").map(BigInt);
  const b = installed.split(".").map(BigInt);

  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) {
      return a[i] > b[i];
    }
  }

  return false;
}

export function parseUpdateMetadata(
  source: string,
  expectedNamespace: string,
): UpdateMetadata | null {
  if (source.length > 65536) return null;

  const header = source.match(
    /^\/\/\s*==UserScript==\s*\r?\n([\s\S]*?)^\/\/\s*==\/UserScript==/m,
  )?.[1];

  if (!header) return null;

  const versions = Array.from(
    header.matchAll(/^\/\/[ \t]*@version[ \t]+([^\r\n]+)$/gm),
  );

  const namespaces = Array.from(
    header.matchAll(/^\/\/[ \t]*@namespace[ \t]+([^\r\n]+)$/gm),
  );

  if (versions.length !== 1 || namespaces.length !== 1) {
    return null;
  }

  const version = versions[0][1].trim();
  const namespace = namespaces[0][1].trim();

  if (
    namespace !== expectedNamespace ||
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)
  ) {
    return null;
  }

  return { version, namespace };
}
