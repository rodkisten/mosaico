import type { MembershipOperation } from "./membership-outbox";

export type MembershipExecutionResult = "confirmed" | "deferred" | "skipped";

export type MembershipExecutorDependencies = {
  account: () => string;
  online: () => boolean;
  now: () => number;
  cooldown: (account: string) => number;
  current: (
    operation: MembershipOperation,
    signal: AbortSignal,
  ) => Promise<boolean>;
  mutate: (
    operation: MembershipOperation,
    signal: AbortSignal,
  ) => Promise<void>;
  reconcile: (
    operation: MembershipOperation,
    signal: AbortSignal,
  ) => Promise<void>;
  confirm: (operation: MembershipOperation) => Promise<void>;
  defer: (
    operation: MembershipOperation,
    cooldownUntil: number,
  ) => Promise<void>;
};

export async function executeMembershipOperation(
  operation: MembershipOperation,
  deps: MembershipExecutorDependencies,
  signal: AbortSignal,
): Promise<MembershipExecutionResult> {
  const eligible = () =>
    !signal.aborted && deps.account() === operation.account && deps.online();

  if (
    !eligible() ||
    operation.nextAt > deps.now() ||
    deps.cooldown(operation.account) > deps.now()
  ) {
    return "skipped";
  }

  const assertSession = () => {
    signal.throwIfAborted();

    if (deps.account() !== operation.account) {
      throw Error("Conta alterada");
    }

    if (!deps.online()) {
      throw Error("Conexão indisponível");
    }
  };

  try {
    assertSession();

    const current = await deps.current(operation, signal);

    assertSession();

    if (current !== operation.selected) {
      if (deps.cooldown(operation.account) > deps.now()) {
        return "skipped";
      }

      await deps.mutate(operation, signal);

      assertSession();
    }

    await deps.reconcile(operation, signal);

    assertSession();

    await deps.confirm(operation);

    return "confirmed";
  } catch {
    if (signal.aborted || deps.account() !== operation.account) {
      return "skipped";
    }

    await deps.defer(operation, deps.cooldown(operation.account));

    return "deferred";
  }
}
