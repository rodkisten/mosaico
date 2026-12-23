import { describe, expect, it, vi } from "vitest";

import { createCaptureReconciliation } from "./prisma-capture-reconciliation.ts";

const source = {
  account_id: "100",
  source_id: "likes",
};

const health = {
  state: "running",
  sessions: 0,
  busy: 0,
  manual: 0,
  draining: 0,
  networkCaptures: 0,
  mosaicoCaptureDomain: true,
  mosaicoListEnvironment: "development",
  contractRegistry: {
    state: "ready",
  },
};

const origin = "https://dev.mosaico.migos.club";
const token = "fixture-token-".repeat(4);

function fixture() {
  const request = vi.fn(
    async (
      _operation: string,
      _params: unknown,
      _signal?: AbortSignal,
    ): Promise<unknown> => health,
  );

  const fetchImpl = vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit): Promise<Response> =>
      Response.json({
        items: [
          {
            source_id: "likes",
            lease_until: null,
          },
        ],
      }),
  );

  const dependencies = {
    environment: "development" as const,
    origin,
    token,
    request,
    fetchImpl,
  };

  return {
    request,
    fetchImpl,
    dependencies,
    adapter: createCaptureReconciliation(dependencies),
  };
}

describe("authenticated recovery reconciliation", () => {
  it("uses authenticated read-only discovery", async () => {
    const f = fixture();

    expect(await f.adapter.reconcile(source)).toEqual({
      daemonIdle: true,
      environmentVerified: true,
      sourceVerified: true,
      leaseUntil: null,
    });

    expect(f.fetchImpl).toHaveBeenCalledTimes(1);

    const [url, init] = f.fetchImpl.mock.calls[0];

    expect(String(url)).toBe(origin + "/v1/captures/100/sources");

    expect(init).toMatchObject({
      method: "GET",
      redirect: "error",
      cache: "no-store",
      headers: {
        authorization: "Bearer " + token,
      },
    });

    expect(f.request.mock.calls.map((call) => call[0])).toEqual(
      Array(4).fill("health"),
    );
  });

  it("preserves the actual lease expiration", async () => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(
      Response.json({
        items: [
          {
            source_id: "likes",
            lease_until: 123456789,
          },
        ],
      }),
    );

    expect((await f.adapter.reconcile(source)).leaseUntil).toBe(123456789);
  });

  it.each(["sessions", "busy", "manual", "draining", "networkCaptures"])(
    "blocks nonzero %s",
    async (field) => {
      const f = fixture();

      f.request.mockResolvedValue({
        ...health,
        [field]: 1,
      });

      await expect(f.adapter.reconcile(source)).rejects.toThrow();

      expect(f.fetchImpl).not.toHaveBeenCalled();
    },
  );

  it("blocks daemon environment drift", async () => {
    const f = fixture();

    f.request.mockResolvedValue({
      ...health,
      mosaicoListEnvironment: "production",
    });

    await expect(f.adapter.reconcile(source)).rejects.toThrow(
      "ENVIRONMENT_MISMATCH",
    );

    expect(f.fetchImpl).not.toHaveBeenCalled();
  });

  it("rechecks daemon after reading leases", async () => {
    const f = fixture();

    f.request
      .mockResolvedValueOnce(health)
      .mockResolvedValueOnce(health)
      .mockResolvedValueOnce(health)
      .mockResolvedValueOnce({
        ...health,
        sessions: 1,
      });

    await expect(f.adapter.reconcile(source)).rejects.toThrow(
      "RECOVERY_DAEMON_NOT_IDLE",
    );
  });
});

describe("recovery API validation", () => {
  it("rejects missing source", async () => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(Response.json({ items: [] }));

    await expect(f.adapter.reconcile(source)).rejects.toThrow(
      "RECOVERY_SOURCE_NOT_FOUND",
    );
  });

  it("rejects duplicate source rows", async () => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(
      Response.json({
        items: [
          {
            source_id: "likes",
            lease_until: null,
          },
          {
            source_id: "likes",
            lease_until: 1000,
          },
        ],
      }),
    );

    await expect(f.adapter.reconcile(source)).rejects.toThrow(
      "RECOVERY_DUPLICATE_SOURCE",
    );
  });

  it.each([
    {},
    { items: null },
    {
      items: [
        {
          source_id: "likes",
          lease_until: "1000",
        },
      ],
    },
    {
      items: [
        {
          source_id: "likes",
        },
      ],
    },
  ])("rejects invalid API response", async (body) => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(Response.json(body));

    await expect(f.adapter.reconcile(source)).rejects.toThrow(
      "RECOVERY_INVALID_RESPONSE",
    );
  });

  it("rejects oversized declared responses", async () => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(
      new Response("{}", {
        headers: {
          "content-length": "1048577",
        },
      }),
    );

    await expect(f.adapter.reconcile(source)).rejects.toThrow(
      "RECOVERY_RESPONSE_TOO_LARGE",
    );
  });

  it("rejects oversized streamed responses", async () => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(new Response("x".repeat(1048577)));

    await expect(f.adapter.reconcile(source)).rejects.toThrow(
      "RECOVERY_RESPONSE_TOO_LARGE",
    );
  });

  it.each([401, 403, 429, 500])("rejects HTTP %s", async (status) => {
    const f = fixture();

    f.fetchImpl.mockResolvedValueOnce(
      new Response("private response", {
        status,
      }),
    );

    await expect(f.adapter.reconcile(source)).rejects.toThrow(
      "RECOVERY_API_UNAVAILABLE",
    );
  });
});

describe("recovery configuration boundaries", () => {
  it("rejects production", () => {
    const f = fixture();

    expect(() =>
      createCaptureReconciliation({
        ...f.dependencies,
        environment: "production",
      }),
    ).toThrow("ENVIRONMENT_NOT_ENABLED");
  });

  it("rejects unexpected origins", () => {
    const f = fixture();

    expect(() =>
      createCaptureReconciliation({
        ...f.dependencies,
        origin: "https://example.com",
      }),
    ).toThrow("ENVIRONMENT_NOT_ENABLED");
  });

  it("rejects invalid tokens", () => {
    const f = fixture();

    expect(() =>
      createCaptureReconciliation({
        ...f.dependencies,
        token: "invalid",
      }),
    ).toThrow("INVALID_TOKEN_FILE");
  });

  it("rejects invalid source identifiers", async () => {
    const f = fixture();

    await expect(
      f.adapter.reconcile({
        account_id: "../100",
        source_id: "likes",
      }),
    ).rejects.toThrow();

    expect(f.request).not.toHaveBeenCalled();
    expect(f.fetchImpl).not.toHaveBeenCalled();
  });
});
