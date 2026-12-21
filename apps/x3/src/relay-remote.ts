export type RemoteStatus =
  | "queued"
  | "processing"
  | "retry"
  | "uncertain"
  | "sent"
  | "failed"
  | "cancelled";

export type RemoteJob = {
  id: string;
  url: string;
  destination: string;
  status: RemoteStatus;
  attempts: number;
  sentAt?: number | null;
  nextAt?: number | null;
  error?: string | null;
};

const statuses = new Set([
  "queued",
  "processing",
  "retry",
  "uncertain",
  "sent",
  "failed",
  "cancelled",
]);

export function validRelayDestination(value: string): boolean {
  return /^-?\d+(?::\d+)?$/.test(value.trim());
}

export function validRelayPreference(value: string): boolean {
  return value.trim() === "" || validRelayDestination(value);
}

export function tweetIdentity(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !["x.com", "www.x.com", "twitter.com", "www.twitter.com"].includes(
        url.hostname,
      )
    )
      return;
    return url.pathname.match(
      /^\/(?:[A-Za-z0-9_]{1,15}|i\/web)\/status\/(\d{1,20})\/?$/,
    )?.[1];
  } catch {
    return;
  }
}

export function sameRelayTweet(original: string, candidate: string) {
  const id = tweetIdentity(original);
  return id !== undefined && tweetIdentity(candidate.trim()) === id;
}

function validTimestamp(value: unknown) {
  return (
    value == null ||
    (typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0 &&
      value <= 8640000000000)
  );
}

export function parseRemoteJobs(value: unknown): RemoteJob[] {
  const data = value as { jobs?: unknown[] } | null;
  if (!Array.isArray(data?.jobs)) throw Error("Invalid queue response");
  const ids = new Set<string>();
  return data.jobs.map((raw) => {
    const job = raw as RemoteJob;
    if (
      !job ||
      typeof job.id !== "string" ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(job.id) ||
      ids.has(job.id) ||
      typeof job.url !== "string" ||
      !tweetIdentity(job.url) ||
      typeof job.destination !== "string" ||
      !validRelayDestination(job.destination) ||
      !statuses.has(job.status) ||
      !Number.isSafeInteger(job.attempts) ||
      job.attempts < 0 ||
      !validTimestamp(job.sentAt) ||
      !validTimestamp(job.nextAt) ||
      (job.error != null && typeof job.error !== "string")
    ) {
      throw Error("Invalid remote job");
    }
    ids.add(job.id);
    return job;
  });
}

export function remoteTerminal(status?: RemoteStatus) {
  return status === "sent" || status === "failed" || status === "cancelled";
}

export function matchAcceptance(
  rows: { id: string; url: string; channel: string }[],
  value: unknown,
) {
  const data = value as { accepted?: boolean; destination?: string } | null;
  if (data?.accepted !== true || !data.destination)
    throw Error("Acceptance not confirmed");
  const jobs = parseRemoteJobs(value);
  const byTweet = new Map<string, RemoteJob>();
  for (const job of jobs) {
    const key = tweetIdentity(job.url)!;
    if (job.destination !== data.destination || byTweet.has(key))
      throw Error("Ambiguous acceptance");
    byTweet.set(key, job);
  }
  const requested = new Set(rows.map((row) => tweetIdentity(row.url)));
  if ([...byTweet.keys()].some((key) => !requested.has(key)))
    throw Error("Unexpected remote job");
  const result = new Map<string, RemoteJob>();
  for (const row of rows) {
    const job = byTweet.get(tweetIdentity(row.url) ?? "");
    if (!job || (row.channel.trim() && row.channel.trim() !== job.destination))
      throw Error("Job identity mismatch");
    result.set(row.id, job);
  }
  return result;
}

export type RemoteDelivery = {
  id: string;
  url: string;
  channel: string;
  origin: string;
  nextAt: number;
  attempts: number;
  sentAt?: number;
  uncertain?: boolean;
  remoteId?: string;
  remoteStatus?: RemoteStatus;
  remoteDestination?: string;
  remoteMissing?: boolean;
  error?: string;
};

export function matchRemoteStatus(rows: RemoteDelivery[], value: unknown) {
  const jobs = new Map(parseRemoteJobs(value).map((job) => [job.id, job]));
  const data = value as { missing?: unknown };
  if (
    !Array.isArray(data.missing) ||
    !data.missing.every((id) => typeof id === "string")
  )
    throw Error("Invalid missing job list");
  const expected = new Set(rows.map((row) => row.remoteId));
  const missing = new Set<string>(data.missing);
  if (
    [...jobs.keys(), ...missing].some((id) => !expected.has(id)) ||
    [...jobs.keys()].some((id) => missing.has(id))
  )
    throw Error("Unexpected remote status");
  const matched = new Map<string, RemoteJob>();
  const missingRows = new Set<string>();
  for (const row of rows) {
    const id = row.remoteId;
    if (!id) throw Error("Missing local remote identity");
    const job = jobs.get(id);
    if (!job) {
      if (!missing.has(id)) throw Error("Incomplete remote status");
      missingRows.add(row.id);
      continue;
    }
    if (
      job.destination !== row.remoteDestination ||
      tweetIdentity(job.url) !== tweetIdentity(row.url)
    )
      throw Error("Remote job identity mismatch");
    matched.set(row.id, job);
  }
  return { matched, missingRows };
}

export function applyRemoteStatus<T extends RemoteDelivery>(
  row: T,
  job: RemoteJob,
  now = Date.now(),
): T {
  if (row.sentAt) return row;
  return {
    ...row,
    remoteId: job.id,
    remoteStatus: job.status,
    remoteDestination: job.destination,
    remoteMissing: false,
    uncertain: job.status === "uncertain",
    sentAt:
      job.status === "sent"
        ? job.sentAt
          ? job.sentAt * 1000
          : now
        : undefined,
    error: job.error ?? undefined,
    attempts: Math.max(row.attempts, job.attempts),
    nextAt:
      job.status === "retry" && job.nextAt
        ? Math.max(now + 15000, job.nextAt * 1000)
        : now + 15000,
  };
}

export function markRemoteMissing<T extends RemoteDelivery>(
  row: T,
  now = Date.now(),
): T {
  if (row.sentAt) return row;
  return {
    ...row,
    remoteMissing: true,
    uncertain: true,
    error:
      "O servidor não encontrou esta referência. Entrega não será reenviada automaticamente.",
    nextAt: now + 60000,
  };
}

export function deliveryState(row: RemoteDelivery, origin: string) {
  if (row.sentAt) return "sent";
  if (row.origin !== origin || !validRelayPreference(row.channel))
    return "blocked";
  if (row.remoteMissing || row.uncertain || row.remoteStatus === "uncertain")
    return "uncertain";
  if (row.remoteStatus === "failed" || row.remoteStatus === "cancelled")
    return "failed";
  if (row.remoteStatus === "processing") return "processing";
  if (row.remoteStatus === "retry" || row.error) return "retry";
  return row.remoteId ? "accepted" : "local";
}

export function resumableDelivery(row: RemoteDelivery, origin: string) {
  return !["sent", "failed", "blocked"].includes(deliveryState(row, origin));
}
