import { observeDom } from "./dom-scheduler";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation } from "@tanstack/react-query";
import { quickAddTargets } from "./quick-add";
import { accountId, read } from "./list-cache";
import { ownedLists, resolveUser, addMember } from "./list-api";
import { confirmListUsage } from "./frecency-store";
import { rememberMembership } from "./profile-lists";

type Slot = { host: HTMLElement; handle: string; key: number };
function Actions({
  handle,
  recent,
  open,
}: {
  handle: string;
  recent: boolean;
  open: (handle: string) => void;
}) {
  const lock = useRef(false);
  const mutation = useMutation({
    mutationFn: async () => {
      const account = accountId();
      if (!account) throw Error("Sessão indisponível");
      const id = await read("recent-list", "", account);
      if (!id) {
        open(handle);
        return false;
      }
      const signal = AbortSignal.timeout(60000);
      const own = await ownedLists(signal);
      if (account !== accountId() || !own.some((l) => l.id === id))
        throw Error("Lista não confirmada");
      const user = await resolveUser(handle, signal);
      if (account !== accountId()) throw Error("Conta alterada");
      await addMember(id, user, signal);
      await confirmListUsage(id, account);
      await rememberMembership(account, handle, user, id);
      return true;
    },
  });
  const cls =
    "xthree:inline-flex xthree:items-center xthree:justify-center xthree:rounded-full xthree:p-2 xthree:text-current xthree:hover:bg-current/10";
  return (
    <span className="xthree:inline-flex" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        data-x3-add={handle}
        className={cls}
        aria-label={"Adicionar @" + handle + " a listas"}
        onClick={(e) => {
          e.preventDefault();
          open(handle);
        }}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
        >
          <path d="M4 6h12M4 12h9M4 18h9M19 10v8m-4-4h8" />
        </svg>
      </button>
      {recent && (
        <button
          type="button"
          data-x3-recent=""
          className={cls}
          disabled={mutation.isPending}
          title={
            mutation.isError
              ? String(mutation.error)
              : "Adicionar à última lista"
          }
          aria-label="Adicionar à última lista"
          onClick={(e) => {
            e.preventDefault();
            if (lock.current) return;
            lock.current = true;
            void mutation
              .mutateAsync()
              .catch(() => {})
              .finally(() => {
                lock.current = false;
              });
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path
              d={
                mutation.isPending
                  ? "M5 12h2m4 0h2m4 0h2"
                  : mutation.isError
                    ? "M12 5v9m0 4v1"
                    : mutation.data
                      ? "m5 12 4 4L19 6"
                      : "M12 5v14M5 12h14"
              }
            />
          </svg>
        </button>
      )}
    </span>
  );
}

export function QuickAddPortals({
  enabled,
  recent,
  open,
}: {
  enabled: boolean;
  recent: boolean;
  open: (handle: string) => void;
}) {
  const [slots, setSlots] = useState<Slot[]>([]);
  useEffect(() => {
    if (!enabled) {
      setSlots([]);
      return;
    }
    const hosts = new Map<Element, Slot>();
    let sequence = 0;
    const reconcile = () => {
      const wanted = new Map(
        quickAddTargets().map((x) => [x.target, x.handle]),
      );
      let changed = false;
      for (const [target, slot] of hosts)
        if (
          !wanted.has(target) ||
          wanted.get(target) !== slot.handle ||
          !slot.host.isConnected
        ) {
          slot.host.remove();
          hosts.delete(target);
          changed = true;
        }
      for (const [target, handle] of wanted)
        if (!hosts.has(target)) {
          const host = document.createElement("span");
          host.dataset.x3Portal = "quick-add";
          target.append(host);
          hosts.set(target, { host, handle, key: ++sequence });
          changed = true;
        }
      if (changed) setSlots([...hosts.values()]);
    };
    const unsubscribe = observeDom(
      reconcile,
      false,
      'article,[role="article"],[data-testid="UserCell"],[data-who-to-follow],a[href$="/following"],header,main button',
    );
    reconcile();
    return () => {
      unsubscribe();
      for (const slot of hosts.values()) slot.host.remove();
      setSlots([]);
    };
  }, [enabled]);
  return enabled ? (
    <>
      {slots.map((slot) =>
        createPortal(
          <Actions handle={slot.handle} recent={recent} open={open} />,
          slot.host,
          slot.key.toString(),
        ),
      )}
    </>
  ) : null;
}
