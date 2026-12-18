export function ownerCandidate(text: string): string | undefined {
  const handles = new Map<string, string>();

  for (const match of text.matchAll(/@([A-Za-z0-9_]{1,15})(?![A-Za-z0-9_])/g)) {
    handles.set(match[1].toLowerCase(), match[1]);
  }

  return handles.size === 1 ? handles.values().next().value : undefined;
}

export function classifyOwner(
  owner: string | undefined,
  viewer: string | undefined,
): 'owned' | 'external' | 'unknown' {
  if (!owner || !viewer) return 'unknown';

  return owner.toLowerCase() === viewer.toLowerCase() ? 'owned' : 'external';
}
