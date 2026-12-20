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
  sentAt?: number;
  error?: string;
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
      job.attempts < 0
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
  const result = new Map<string, RemoteJob>();
  for (const row of rows) {
    const job = byTweet.get(tweetIdentity(row.url) ?? "");
    if (!job || (row.channel.trim() && row.channel.trim() !== job.destination))
      throw Error("Job identity mismatch");
    result.set(row.id, job);
  }
  return result;
}
