import { createHash, randomUUID } from "node:crypto";
import {
  link,
  mkdir,
  open,
  readFile,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

export type MediaJobState =
  | "pending"
  | "downloading"
  | "prepared"
  | "sending"
  | "delivered"
  | "rejected"
  | "uncertain";

export interface MediaJobIntent {
  identity: string;
  destination: string;
  botId: string;
  operationId: string;
  bytes: number;
  presentationHash: string;
}

export interface MediaJournalRecord {
  id: string;
  fingerprint: string;
  state: MediaJobState;
  bytes: number;
  updatedAt: string;
  messageId?: number;
}

export interface JournalAdmission {
  record: MediaJournalRecord;
  created: boolean;
}

const transitions: Record<MediaJobState, readonly MediaJobState[]> = {
  pending: ["downloading", "rejected"],
  downloading: ["prepared", "rejected"],
  prepared: ["sending", "rejected"],
  sending: ["delivered", "uncertain"],
  delivered: [],
  rejected: [],
  uncertain: [],
};

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function validId(value: string): boolean {
  return /^[a-f0-9]{64}$/.test(value);
}

function validText(value: string): boolean {
  return typeof value === "string" && value.length > 0 && value.length <= 2048;
}

function validateIntent(intent: MediaJobIntent): void {
  if (
    !validText(intent.identity) ||
    !validText(intent.operationId) ||
    !/^-?\d{1,20}(?::[1-9]\d{0,14})?$/.test(intent.destination) ||
    !/^\d{1,20}$/.test(intent.botId) ||
    !validId(intent.presentationHash) ||
    !Number.isSafeInteger(intent.bytes) ||
    intent.bytes <= 0 ||
    intent.bytes > 2_000_000_000
  ) {
    throw new Error("invalid_media_intent");
  }
}

export function mediaJobId(intent: MediaJobIntent): string {
  validateIntent(intent);

  return digest(
    JSON.stringify([
      "media-v1",
      intent.identity,
      intent.destination,
      intent.botId,
      intent.operationId,
    ]),
  );
}

function fingerprint(intent: MediaJobIntent): string {
  return digest(
    JSON.stringify([mediaJobId(intent), intent.bytes, intent.presentationHash]),
  );
}

async function syncDirectory(directory: string): Promise<void> {
  const handle = await open(directory, "r");

  try {
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function removeTemporary(path: string): Promise<void> {
  await unlink(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

function assertTransition(
  record: MediaJournalRecord,
  state: MediaJobState,
  messageId?: number,
): void {
  if (!transitions[record.state].includes(state)) {
    throw new Error("invalid_media_transition");
  }

  if (
    state === "delivered" &&
    (typeof messageId !== "number" ||
      !Number.isSafeInteger(messageId) ||
      messageId <= 0)
  ) {
    throw new Error("invalid_message_id");
  }

  if (state !== "delivered" && messageId !== undefined) {
    throw new Error("unexpected_message_id");
  }
}

export class MediaJournal {
  private readonly directory: string;

  constructor(directory: string) {
    this.directory = directory;
  }

  private path(id: string): string {
    if (!validId(id)) {
      throw new Error("invalid_job_id");
    }

    return join(this.directory, `${id}.json`);
  }

  async initialize(): Promise<void> {
    await mkdir(this.directory, {
      recursive: true,
      mode: 0o700,
    });
  }

  async read(id: string): Promise<MediaJournalRecord | null> {
    try {
      const raw = await readFile(this.path(id), "utf8");
      const record = JSON.parse(raw) as MediaJournalRecord;

      if (
        record.id !== id ||
        !validId(record.fingerprint) ||
        !Object.hasOwn(transitions, record.state)
      ) {
        throw new Error("corrupt_media_journal");
      }

      return record;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }

      throw error;
    }
  }

  private async writeTemporary(record: MediaJournalRecord): Promise<string> {
    const temporary = `${this.path(record.id)}.${randomUUID()}.tmp`;

    try {
      await writeFile(temporary, `${JSON.stringify(record)}\n`, {
        mode: 0o600,
        flag: "wx",
        flush: true,
      });

      return temporary;
    } catch (error) {
      await removeTemporary(temporary);
      throw error;
    }
  }

  async admit(intent: MediaJobIntent): Promise<JournalAdmission> {
    const id = mediaJobId(intent);

    const record: MediaJournalRecord = {
      id,
      fingerprint: fingerprint(intent),
      state: "pending",
      bytes: intent.bytes,
      updatedAt: new Date().toISOString(),
    };

    const temporary = await this.writeTemporary(record);

    try {
      await link(temporary, this.path(id));
      await syncDirectory(this.directory);

      return { record, created: true };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
        throw error;
      }

      const existing = await this.read(id);

      if (!existing || existing.fingerprint !== record.fingerprint) {
        throw new Error("idempotency_conflict");
      }

      return {
        record: existing,
        created: false,
      };
    } finally {
      await removeTemporary(temporary);
    }
  }

  private async replace(record: MediaJournalRecord): Promise<void> {
    const temporary = await this.writeTemporary(record);

    try {
      await rename(temporary, this.path(record.id));
      await syncDirectory(this.directory);
    } finally {
      await removeTemporary(temporary);
    }
  }

  async transition(
    id: string,
    expected: MediaJobState,
    next: MediaJobState,
    messageId?: number,
  ): Promise<MediaJournalRecord> {
    const lockPath = `${this.path(id)}.lock`;
    const lock = await open(lockPath, "wx", 0o600);

    try {
      const record = await this.read(id);

      if (!record || record.state !== expected) {
        throw new Error("media_state_conflict");
      }

      assertTransition(record, next, messageId);

      const updated: MediaJournalRecord = {
        ...record,
        state: next,
        updatedAt: new Date().toISOString(),
        ...(messageId === undefined ? {} : { messageId }),
      };

      await this.replace(updated);

      return updated;
    } finally {
      try {
        await lock.close();
      } finally {
        await unlink(lockPath);
      }
    }
  }
}

export function requiresReconciliation(state: MediaJobState): boolean {
  return state === "sending" || state === "uncertain";
}
