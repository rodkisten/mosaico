import { afterEach, describe, expect, it, vi } from "vitest";

import { mkdtemp, readFile, writeFile, rm, stat } from "node:fs/promises";

import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import {
  recoverPersistentCapture,
  createPersistentCaptureGuard,
} from "./prisma-capture-guard.ts";

const time = 1_000_000;

const source = {
  account_id: "100",
  source_id: "likes",
};

const directories: string[] = [];

const healthy = {
  daemonIdle: true,
  environmentVerified: true,
  sourceVerified: true,
  leaseUntil: null,
};

function interrupted() {
  return {
    version: 1,
    active: {
      id: randomUUID(),
      source,
      startedAt: time - 240_000,
    },
    quarantined: true,
    accounts: {
      "100": time + 1_200_000,
      "200": time + 600_000,
    },
  };
}

async function fixture(state: unknown = interrupted()) {
  const directory = await mkdtemp(join(tmpdir(), "prisma-recovery-"));

  directories.push(directory);

  const path = join(directory, "capture-state.json");

  const write = async (value: unknown) => {
    await writeFile(path, JSON.stringify(value) + "\n", { mode: 0o600 });
  };

  await write(state);

  const reconcile = vi.fn(async () => ({
    ...healthy,
  }));

  const dependencies = {
    directory,
    reconcile,
    now: () => time,
  };

  return {
    directory,
    path,
    reconcile,
    dependencies,
    write,

    read: async () => JSON.parse(await readFile(path, "utf8")),

    inspect: () => recoverPersistentCapture(dependencies, "inspect"),

    apply: () => recoverPersistentCapture(dependencies, "apply"),
  };
}

afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) =>
      rm(directory, {
        recursive: true,
        force: true,
      }),
    ),
  );
});

describe("capture recovery inspection", () => {
  it("does not mutate state during inspection", async () => {
    const f = await fixture();
    const before = await readFile(f.path);

    expect(await f.inspect()).toMatchObject({
      code: "RECOVERY_READY",
      changed: false,
    });

    expect(await readFile(f.path)).toEqual(before);
    expect(f.reconcile).toHaveBeenCalledWith(source);
  });

  it("does not reconcile healthy state", async () => {
    const f = await fixture({
      version: 1,
      active: null,
      quarantined: false,
      accounts: {},
    });

    expect(await f.apply()).toEqual({
      code: "RECOVERY_NOT_REQUIRED",
      changed: false,
    });

    expect(f.reconcile).not.toHaveBeenCalled();
  });

  it("blocks quarantine without source context", async () => {
    const f = await fixture({
      version: 1,
      active: null,
      quarantined: true,
      accounts: {},
    });

    expect(await f.apply()).toMatchObject({
      code: "RECOVERY_CONTEXT_MISSING",
      changed: false,
    });
  });

  it("blocks recent interrupted execution", async () => {
    const state = interrupted();

    state.active.startedAt = time - 1000;

    const f = await fixture(state);

    expect(await f.apply()).toMatchObject({
      code: "RECOVERY_SETTLING",
      changed: false,
    });

    expect(f.reconcile).not.toHaveBeenCalled();
  });

  it("blocks future execution timestamps", async () => {
    const state = interrupted();

    state.active.startedAt = time + 1000;

    const f = await fixture(state);

    expect(await f.apply()).toMatchObject({
      code: "RECOVERY_CLOCK_UNCERTAIN",
      changed: false,
    });
  });

  it("rejects corrupt persistent state", async () => {
    const f = await fixture({ version: 999 });

    await expect(f.apply()).rejects.toThrow();

    expect(f.reconcile).not.toHaveBeenCalled();
  });
});

describe("capture recovery reconciliation", () => {
  it.each(["daemonIdle", "environmentVerified", "sourceVerified"] as const)(
    "requires %s",
    async (field) => {
      const f = await fixture();

      f.reconcile.mockResolvedValueOnce({
        ...healthy,
        [field]: false,
      });

      const before = await readFile(f.path);

      expect(await f.apply()).toMatchObject({
        code: "RECOVERY_UNCONFIRMED",
        changed: false,
      });

      expect(await readFile(f.path)).toEqual(before);
    },
  );

  it("preserves active remote leases", async () => {
    const f = await fixture();

    const result = await recoverPersistentCapture(
      {
        ...f.dependencies,
        reconcile: async () => ({
          ...healthy,
          leaseUntil: time + 1000,
        }),
      },
      "apply",
    );

    expect(result).toMatchObject({
      code: "RECOVERY_LEASE_ACTIVE",
      changed: false,
    });

    expect((await f.read()).quarantined).toBe(true);
  });

  it("accepts expired remote leases", async () => {
    const f = await fixture();

    const result = await recoverPersistentCapture(
      {
        ...f.dependencies,
        reconcile: async () => ({
          ...healthy,
          leaseUntil: time - 1,
        }),
      },
      "inspect",
    );

    expect(result.code).toBe("RECOVERY_READY");
  });

  it("blocks unavailable reconciliation", async () => {
    const f = await fixture();

    f.reconcile.mockRejectedValueOnce(new Error("private transport detail"));

    expect(await f.apply()).toEqual({
      code: "RECOVERY_UNAVAILABLE",
      changed: false,
    });
  });

  it("refuses changed state during reconciliation", async () => {
    const f = await fixture();

    f.reconcile.mockImplementationOnce(async () => {
      const state = await f.read();

      state.accounts["300"] = time + 300_000;

      await f.write(state);

      return healthy;
    });

    expect(await f.apply()).toMatchObject({
      code: "RECOVERY_STATE_CHANGED",
      changed: false,
    });

    expect((await f.read()).accounts["300"]).toBe(time + 300_000);
  });
});

describe("capture recovery persistence", () => {
  it("preserves longer and unrelated cooldowns", async () => {
    const f = await fixture();

    expect(await f.apply()).toEqual({
      code: "RECOVERY_APPLIED",
      changed: true,
      cooldownUntil: time + 1_200_000,
    });

    expect(await f.read()).toEqual({
      version: 1,
      active: null,
      quarantined: false,
      accounts: {
        "100": time + 1_200_000,
        "200": time + 600_000,
      },
    });

    expect((await stat(f.path)).mode & 0o777).toBe(0o600);
  });

  it("adds a conservative account cooldown", async () => {
    const state = interrupted();

    state.accounts["100"] = time + 1000;

    const f = await fixture(state);

    await f.apply();

    expect((await f.read()).accounts["100"]).toBe(time + 900_000);
  });

  it("is idempotent after successful recovery", async () => {
    const f = await fixture();

    expect((await f.apply()).code).toBe("RECOVERY_APPLIED");

    expect((await f.apply()).code).toBe("RECOVERY_NOT_REQUIRED");

    expect(f.reconcile).toHaveBeenCalledTimes(1);
  });

  it("restores guard without bypassing cooldown", async () => {
    const f = await fixture();

    await f.apply();

    const execute = vi.fn(async () => ({
      code: "OK",
    }));

    const guard = await createPersistentCaptureGuard({
      directory: f.directory,
      now: () => time,
      execute,
    });

    expect(guard.status()).toMatchObject({
      quarantined: false,
      interrupted: false,
      coolingAccounts: 2,
    });

    expect(await guard.execute(source)).toEqual({
      code: "NOT_DUE",
    });

    expect(execute).not.toHaveBeenCalled();
  });
});
