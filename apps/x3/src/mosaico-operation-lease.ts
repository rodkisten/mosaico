import { accountId } from "./list-cache";
import { mosaicoRequest } from "./mosaico-client";

const LEASE_MS = 120000;
const SAFETY_MS = 5000;

type Claim = {
  lease_token: string;
  lease_until: number;
  account_id?: string;
};

export class OperationLease {
  private readonly abort = new AbortController();
  readonly signal: AbortSignal;
  private deadline: number;
  private heartbeat: Promise<void> | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    readonly account: string,
    readonly path: string,
    private readonly token: string,
    expiresAt: number,
    startedAt: number,
    signal: AbortSignal,
  ) {
    this.deadline = Math.min(expiresAt, startedAt + LEASE_MS) - SAFETY_MS;
    this.signal = AbortSignal.any([signal, this.abort.signal]);
  }

  static async claim(account: string, path: string, signal: AbortSignal) {
    signal.throwIfAborted();
    const startedAt = Date.now();
    const claim = await mosaicoRequest<Claim>(
      account,
      "POST",
      path + "/claim",
      { provider: "x3", accountId: account },
    );
    if (
      !claim.lease_token ||
      !Number.isSafeInteger(claim.lease_until) ||
      (claim.account_id && claim.account_id !== account)
    ) {
      throw Error("Lease inválido");
    }
    return new OperationLease(
      account,
      path,
      claim.lease_token,
      claim.lease_until,
      startedAt,
      signal,
    );
  }

  guard = () => {
    this.signal.throwIfAborted();
    if (accountId() !== this.account) throw Error("Conta alterada");
    if (!Number.isFinite(this.deadline) || Date.now() >= this.deadline) {
      throw Error("Lease expirado");
    }
  };

  request<T>(method: "GET" | "POST", suffix: string, body?: unknown) {
    this.guard();
    return mosaicoRequest<T>(
      this.account,
      method,
      this.path + suffix,
      body,
      this.token,
    );
  }

  renew() {
    this.guard();
    this.heartbeat ??= this.refresh().finally(() => {
      this.heartbeat = undefined;
    });
    return this.heartbeat;
  }

  private async refresh() {
    const startedAt = Date.now();
    try {
      const result = await this.request<{ leaseUntil: number }>(
        "POST",
        "/heartbeat",
      );
      this.guard();
      if (!Number.isSafeInteger(result.leaseUntil)) {
        throw Error("Lease inválido");
      }
      this.deadline =
        Math.min(result.leaseUntil, startedAt + LEASE_MS) - SAFETY_MS;
      this.guard();
    } catch (error) {
      this.abort.abort(error);
      throw error;
    }
  }

  start() {
    this.guard();
    this.timer = setInterval(() => {
      void Promise.resolve()
        .then(() => this.renew())
        .catch((error: unknown) => this.abort.abort(error));
    }, 30000);
  }

  stop() {
    clearInterval(this.timer);
  }

  // The server independently rejects stale tokens. Failure to finalize
  // leaves the lease to expire without authorizing another mutation.
  release(body: unknown) {
    return mosaicoRequest(
      this.account,
      "POST",
      this.path + "/result",
      body,
      this.token,
    );
  }
}
