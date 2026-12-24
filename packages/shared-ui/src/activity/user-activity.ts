export type ActivityIdentity = {
  accountId: string;
  authorId: string;
};

export type ActivityState = "saved" | "sent" | "pending" | "failed" | "removed";

export type ActivityEvent = ActivityIdentity & {
  publicationId: string;
  streamId: string;
  state: ActivityState;
  revision: number;
};

export type UserActivitySummary = ActivityIdentity & {
  saved: number;
  sent: number;
  pending: number;
  failed: number;
};

type PublicationState = {
  saved: boolean;
  sent: boolean;
  pending: boolean;
  failed: boolean;
};

const numericId = /^\d+$/;

function validIdentity(identity: ActivityIdentity): boolean {
  return (
    numericId.test(identity.accountId) && numericId.test(identity.authorId)
  );
}

function validEvent(event: ActivityEvent): boolean {
  return (
    validIdentity(event) &&
    numericId.test(event.publicationId) &&
    event.streamId.length > 0 &&
    Number.isSafeInteger(event.revision) &&
    event.revision >= 0 &&
    ["saved", "sent", "pending", "failed", "removed"].includes(event.state)
  );
}

function latestEvents(
  identity: ActivityIdentity,
  events: readonly ActivityEvent[],
): ActivityEvent[] {
  const latest = new Map<string, ActivityEvent>();

  for (const event of events) {
    if (!validEvent(event)) {
      throw Error("Invalid activity event");
    }

    if (
      event.accountId !== identity.accountId ||
      event.authorId !== identity.authorId
    ) {
      continue;
    }

    const key = JSON.stringify([event.publicationId, event.streamId]);

    const previous = latest.get(key);

    if (
      previous &&
      previous.revision === event.revision &&
      previous.state !== event.state
    ) {
      throw Error("Conflicting activity revision");
    }

    if (!previous || previous.revision < event.revision) {
      latest.set(key, event);
    }
  }

  return [...latest.values()];
}

function publicationStates(
  events: readonly ActivityEvent[],
): Map<string, PublicationState> {
  const publications = new Map<string, PublicationState>();

  for (const event of events) {
    if (event.state === "removed") continue;

    const state = publications.get(event.publicationId) ?? {
      saved: false,
      sent: false,
      pending: false,
      failed: false,
    };

    state[event.state] = true;
    publications.set(event.publicationId, state);
  }

  return publications;
}

export function summarizeUserActivity(
  identity: ActivityIdentity,
  events: readonly ActivityEvent[],
): UserActivitySummary {
  if (!validIdentity(identity)) {
    throw Error("Invalid activity identity");
  }

  const publications = publicationStates(latestEvents(identity, events));

  const summary: UserActivitySummary = {
    ...identity,
    saved: 0,
    sent: 0,
    pending: 0,
    failed: 0,
  };

  for (const state of publications.values()) {
    if (state.saved) summary.saved++;
    if (state.sent) summary.sent++;
    if (state.pending) summary.pending++;
    if (state.failed) summary.failed++;
  }

  return summary;
}
