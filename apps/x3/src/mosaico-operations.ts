import { accountId } from "./list-cache";
import { ownedLists, fetchMembers, addMember } from "./list-api";
import { mosaicoRequest, mosaicoPages } from "./mosaico-client";
import { syncMosaicoList } from "./mosaico-sync";

type Operation = {
  id: string;
  status: string;
  payload: string;
  lease_until?: number;
  attempts?: number;
};
type Payload = {
  sourceListId: string;
  targetListId: string;
  userIds: string[];
};

export async function executeMosaicoCopy(
  id: string,
  progress: (done: number, total: number) => void,
  signal: AbortSignal,
) {
  const account = accountId();
  if (!account || !/^[a-f0-9-]{36}$/i.test(id))
    throw Error("Operação inválida");
  if (!navigator.locks) throw Error("Web Locks indisponível");
  return navigator.locks.request(
    "x3:mosaico:operations:" + account,
    async () => {
      const guard = () => {
        signal.throwIfAborted();
        if (account !== accountId()) throw Error("Conta alterada");
      };
      let lease: string | undefined;
      const request = <T>(
        method: "GET" | "POST",
        path: string,
        body?: unknown,
      ) => {
        if (account !== accountId()) throw Error("Conta alterada");
        return mosaicoRequest<T>(account, method, path, body, lease);
      };
      guard();
      const operations = await mosaicoPages<Operation>(account, "/operations");
      const operation = operations.find(
        (o) =>
          o.id === id &&
          (o.status === "pending" ||
            (o.status === "running" && (o.lease_until ?? 0) <= Date.now())),
      );
      if (!operation) throw Error("Operação não está pendente");
      const payload = JSON.parse(operation.payload) as Payload;
      const { sourceListId, targetListId, userIds } = payload;
      if (
        !Array.isArray(userIds) ||
        !userIds.length ||
        userIds.length > 80 ||
        sourceListId === targetListId ||
        ![sourceListId, targetListId, ...userIds].every(
          (x) => typeof x === "string" && /^\d{1,30}$/.test(x),
        )
      )
        throw Error("Payload inválido");
      const owned = await ownedLists(signal);
      if (!owned.some((l) => l.id === targetListId))
        throw Error("Destino não pertence à conta");
      const source = new Set(
        (await fetchMembers(sourceListId, signal)).map((m) => m.userId),
      );
      if (!userIds.every((u) => source.has(u)))
        throw Error("Origem não confirma todos os membros");
      const existing = new Set(
        (await fetchMembers(targetListId, signal)).map((m) => m.userId),
      );
      guard();
      const claim = await request<{ lease_token: string }>(
        "POST",
        "/operations/" + id + "/claim",
      );
      lease = claim.lease_token;
      if (!lease) throw Error("Lease ausente");
      const path = "/operations/" + id;
      const unique = [...new Set(userIds)];
      let done = 0;
      try {
        for (const userId of unique) {
          guard();
          await request("POST", path + "/heartbeat");
          guard();
          if (!existing.has(userId))
            await addMember(targetListId, userId, signal);
          guard();
          await request("POST", path + "/members/" + userId, {
            status: "complete",
          });
          done++;
          progress(done, unique.length);
        }
      } catch {
        await request("POST", "/operations/" + id + "/result", {
          status: "failed",
          retry: true,
          detail:
            "Confirmados: " +
            done +
            "/" +
            unique.length +
            ". Verifique o destino antes de repetir.",
        });
        throw Error("Cópia interrompida; verifique o destino");
      }
      await request("POST", "/operations/" + id + "/result", {
        status: "complete",
        detail: "Confirmados: " + done + "/" + unique.length,
      });
      await syncMosaicoList(targetListId, progress, signal);
    },
  );
}
