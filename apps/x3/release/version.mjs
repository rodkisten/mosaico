export function parseVersion(value) {
  if (
    typeof value !== "string" ||
    !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value)
  ) {
    throw new Error(`Invalid version: ${value}`);
  }

  return value.split(".").map(BigInt);
}

export function compareVersions(left, right) {
  const a = parseVersion(left);
  const b = parseVersion(right);

  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return 1;
    if (a[i] < b[i]) return -1;
  }

  return 0;
}

export function nextVersion(current, floor = current) {
  const highest = compareVersions(current, floor) >= 0 ? current : floor;

  const [major, minor, patch] = parseVersion(highest);

  return `${major}.${minor}.${patch + 1n}`;
}

export function reserveVersion(registry, request) {
  if (registry.schema !== 1) {
    throw new Error("Unsupported registry schema");
  }

  if (!request.id || !request.branch || !request.commit) {
    throw new Error("Incomplete reservation");
  }

  const reservations = registry.reservations ?? {};
  const existing = Object.hasOwn(reservations, request.id)
    ? reservations[request.id]
    : undefined;

  if (existing) {
    if (
      existing.branch !== request.branch ||
      existing.commit !== request.commit
    ) {
      throw new Error("Reservation identity conflict");
    }

    return {
      registry,
      reservation: existing,
      reused: true,
    };
  }

  const version = nextVersion(
    registry.version,
    request.floor ?? registry.version,
  );

  const reservation = {
    branch: request.branch,
    commit: request.commit,
    version,
  };

  return {
    registry: {
      ...registry,
      version,
      reservations: {
        ...reservations,
        [request.id]: reservation,
      },
    },
    reservation,
    reused: false,
  };
}
