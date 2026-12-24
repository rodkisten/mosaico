import assert from "node:assert/strict";
import test from "node:test";

import { withSafeLock } from "../src/safe-lock.ts";

async function usingLocks(locks, run) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");

  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { locks },
  });

  try {
    return await run();
  } finally {
    if (descriptor) {
      Object.defineProperty(globalThis, "navigator", descriptor);
    } else {
      delete globalThis.navigator;
    }
  }
}

test("uses native lock when supported", async () => {
  let requests = 0;

  await usingLocks(
    {
      async request(name, options, callback) {
        requests++;

        assert.equal(name, "native");
        assert.equal(options.mode, "exclusive");

        return callback();
      },
    },
    async () => {
      assert.equal(await withSafeLock("native", async () => 42), 42);
    },
  );

  assert.equal(requests, 1);
});

test("falls back when WebLocks is missing", async () => {
  await usingLocks(undefined, async () => {
    assert.equal(await withSafeLock("missing", async () => 42), 42);
  });
});

test("falls back when Safari rejects WebLocks", async () => {
  let executions = 0;

  await usingLocks(
    {
      async request() {
        throw new DOMException("Unavailable", "NotSupportedError");
      },
    },
    async () => {
      await withSafeLock("safari", async () => {
        executions++;
      });
    },
  );

  assert.equal(executions, 1);
});

test("does not retry a callback that already started", async () => {
  let executions = 0;

  await usingLocks(
    {
      async request(name, options, callback) {
        return callback();
      },
    },
    async () => {
      await assert.rejects(
        withSafeLock("no-retry", async () => {
          executions++;

          throw new DOMException("Operation failed", "NotSupportedError");
        }),
        { name: "NotSupportedError" },
      );
    },
  );

  assert.equal(executions, 1);
});

test("unexpected native lock errors propagate", async () => {
  await usingLocks(
    {
      async request() {
        throw Error("Unexpected failure");
      },
    },
    async () => {
      await assert.rejects(
        withSafeLock("unexpected", async () => {
          assert.fail("Must not execute");
        }),
        /Unexpected failure/,
      );
    },
  );
});

test("local fallback serializes the same lock", async () => {
  await usingLocks(undefined, async () => {
    const order = [];

    await Promise.all([
      withSafeLock("serial", async () => {
        order.push("first:start");

        await new Promise((resolve) => setTimeout(resolve, 10));

        order.push("first:end");
      }),

      withSafeLock("serial", async () => {
        order.push("second:start");
        order.push("second:end");
      }),
    ]);

    assert.deepEqual(order, [
      "first:start",
      "first:end",
      "second:start",
      "second:end",
    ]);
  });
});

test("different lock names remain independent", async () => {
  await usingLocks(undefined, async () => {
    let release;

    const gate = new Promise((resolve) => {
      release = resolve;
    });

    const first = withSafeLock("account:1", async () => gate);

    try {
      assert.equal(
        await withSafeLock("account:2", async () => "independent"),
        "independent",
      );
    } finally {
      release();
      await first;
    }
  });
});

test("failed local operations do not poison the queue", async () => {
  await usingLocks(undefined, async () => {
    await assert.rejects(
      withSafeLock("recover", async () => {
        throw Error("Failed");
      }),
    );

    assert.equal(await withSafeLock("recover", async () => "ok"), "ok");
  });
});

test("aborted operations never execute", async () => {
  await usingLocks(undefined, async () => {
    const controller = new AbortController();

    controller.abort();

    await assert.rejects(
      withSafeLock(
        "abort",
        async () => {
          assert.fail("Must not execute");
        },
        controller.signal,
      ),
      { name: "AbortError" },
    );
  });
});

test("aborted queued operations never execute", async () => {
  await usingLocks(undefined, async () => {
    let release;

    const gate = new Promise((resolve) => {
      release = resolve;
    });

    const first = withSafeLock("queued-abort", async () => gate);

    const controller = new AbortController();

    const second = withSafeLock(
      "queued-abort",
      async () => {
        assert.fail("Must not execute");
      },
      controller.signal,
    );

    controller.abort();

    release();

    await first;

    await assert.rejects(second, {
      name: "AbortError",
    });
  });
});
