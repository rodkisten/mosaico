export async function pendingClassificationAvailable(
  db: D1Database,
): Promise<boolean> {
  try {
    const result = await db
      .prepare("SELECT classification " + "FROM captured_tweet_origins LIMIT 0")
      .all();

    return result.success === true;
  } catch {
    return false;
  }
}

export async function captureClaimResponse<T extends Record<string, unknown>>(
  db: D1Database,
  lease: T,
  leaseToken: string,
) {
  const previous =
    typeof lease.capabilities === "object" &&
    lease.capabilities !== null &&
    !Array.isArray(lease.capabilities)
      ? lease.capabilities
      : {};

  const capabilities: Record<string, unknown> = {
    ...previous,
  };

  delete capabilities.pendingClassification;

  if (await pendingClassificationAvailable(db)) {
    capabilities.pendingClassification = true;
  }

  return {
    ...lease,
    leaseToken,
    capabilities,
  };
}
