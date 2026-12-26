import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
  chmod,
  mkdir,
  readdir,
  realpath,
  stat,
  statfs,
  unlink,
} from "node:fs/promises";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { MAX_MEDIA_BYTES } from "./media-policy.ts";

export interface SpoolConfig {
  directory: string;
  quotaBytes: number;
  reserveBytes: number;
  maximumConcurrent: number;
}

export interface SpoolInput {
  expectedBytes: number;
  expectedSha256?: string;
  signal: AbortSignal;
}

export interface SpooledMedia {
  path: string;
  bytes: number;
  sha256: string;
  release(): Promise<void>;
}

function validateConfig(config: SpoolConfig): void {
  if (
    !Number.isSafeInteger(config.quotaBytes) ||
    config.quotaBytes <= 0 ||
    !Number.isSafeInteger(config.reserveBytes) ||
    config.reserveBytes < 0 ||
    !Number.isSafeInteger(config.maximumConcurrent) ||
    config.maximumConcurrent < 1
  ) {
    throw new Error("SPOOL_CONFIG_INVALID");
  }
}

function validateInput(input: SpoolInput): void {
  if (
    !Number.isSafeInteger(input.expectedBytes) ||
    input.expectedBytes <= 0 ||
    input.expectedBytes > MAX_MEDIA_BYTES
  ) {
    throw new Error("MEDIA_SIZE_INVALID");
  }

  if (
    input.expectedSha256 !== undefined &&
    !/^[a-f0-9]{64}$/.test(input.expectedSha256)
  ) {
    throw new Error("MEDIA_HASH_INVALID");
  }
}

async function existingBytes(directory: string): Promise<number> {
  let bytes = 0;

  for (const entry of await readdir(directory, {
    withFileTypes: true,
  })) {
    if (!entry.isFile()) {
      throw new Error("SPOOL_UNEXPECTED_ENTRY");
    }

    bytes += (await stat(join(directory, entry.name))).size;
  }

  return bytes;
}

function createMeter(expectedBytes: number) {
  const hash = createHash("sha256");
  let bytes = 0;

  const stream = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      bytes += chunk.length;

      if (bytes > expectedBytes) {
        callback(new Error("MEDIA_SIZE_EXCEEDED"));
        return;
      }

      hash.update(chunk);
      callback(null, chunk);
    },
  });

  return {
    stream,
    finish() {
      if (bytes !== expectedBytes) {
        throw new Error("MEDIA_SIZE_MISMATCH");
      }

      return { bytes, sha256: hash.digest("hex") };
    },
  };
}

export class MediaSpool {
  private active = 0;
  private reserved = 0;
  private admission = Promise.resolve();

  private readonly config: SpoolConfig;

  constructor(config: SpoolConfig) {
    validateConfig(config);
    this.config = config;
  }

  private async reserve(bytes: number): Promise<void> {
    const previous = this.admission;
    let unlock = () => {};

    this.admission = new Promise<void>((resolve) => {
      unlock = resolve;
    });

    await previous;

    try {
      if (this.active >= this.config.maximumConcurrent) {
        throw new Error("SPOOL_BUSY");
      }

      const used = await existingBytes(this.config.directory);

      if (used + this.reserved + bytes > this.config.quotaBytes) {
        throw new Error("SPOOL_QUOTA_EXCEEDED");
      }

      const disk = await statfs(this.config.directory);
      const available = disk.bavail * disk.bsize;

      if (available - this.reserved - bytes < this.config.reserveBytes) {
        throw new Error("SPOOL_DISK_PRESSURE");
      }

      this.active++;
      this.reserved += bytes;
    } finally {
      unlock();
    }
  }

  async store(source: Readable, input: SpoolInput): Promise<SpooledMedia> {
    let admitted = false;
    let path: string | undefined;

    try {
      validateInput(input);
      input.signal.throwIfAborted();

      await mkdir(this.config.directory, {
        recursive: true,
        mode: 0o700,
      });

      if ((await realpath(this.config.directory)) !== this.config.directory) {
        throw new Error("SPOOL_PATH_INVALID");
      }

      await chmod(this.config.directory, 0o700);

      await this.reserve(input.expectedBytes);
      admitted = true;

      path = join(this.config.directory, randomUUID() + ".media");

      const meter = createMeter(input.expectedBytes);

      await pipeline(
        source,
        meter.stream,
        createWriteStream(path, {
          flags: "wx",
          mode: 0o600,
        }),
        { signal: input.signal },
      );

      const result = meter.finish();

      if (input.expectedSha256 && result.sha256 !== input.expectedSha256) {
        throw new Error("MEDIA_HASH_MISMATCH");
      }

      const completedPath = path;

      return {
        path: completedPath,
        ...result,
        async release() {
          await unlink(completedPath).catch((error) => {
            if (error.code !== "ENOENT") throw error;
          });
        },
      };
    } catch (error) {
      source.destroy();

      if (path) {
        await unlink(path).catch(() => undefined);
      }

      throw error;
    } finally {
      if (admitted) {
        this.active--;
        this.reserved -= input.expectedBytes;
      }
    }
  }
}
