import { debug } from "./debug";
import { mosaicoPages } from "./mosaico-client";
import { accountId, read, save } from "./list-cache";
import { mosaicoListCatalog, fetchMembers, resolveUser } from "./list-api";
import { uploadSnapshot, type Snapshot } from "./mosaico-refresh";

export async function syncMosaicoList(
  listId: string,
  progress: (done: number, total: number) => void,
  signal: AbortSignal,
  catalog?: Awaited<ReturnType<typeof mosaicoListCatalog>>,
) {
  const id = crypto.randomUUID();
  const trace = (status: string, detail: string) =>
    debug("mosaico-trace", status, id, listId + " · " + detail);
  trace("queued", "Iniciando sincronização");
  try {
    const account = accountId();
    if (!account) throw Error("Sessão indisponível");
    trace("attempt", "Resolver catálogo");
    const lists = catalog ?? (await mosaicoListCatalog(signal));
    const list = lists.find((l) => l.id === listId);
    if (!list) throw Error("Lista ausente no catálogo: " + listId);
    const ownerId =
      list.ownerId ??
      (list.ownerHandle
        ? await resolveUser(list.ownerHandle, signal)
        : undefined);
    if (!ownerId)
      throw Error("Proprietário numérico não confirmado: " + list.name);
    const pending = await read<{ snapshot: Snapshot } | null>(
      "mosaico:pending:" + listId,
      null,
      account,
    );
    if (
      pending?.snapshot &&
      pending.snapshot.ownerId === account &&
      pending.snapshot.listId === listId
    ) {
      trace("attempt", "Retomar snapshot persistido");
      await uploadSnapshot(account, pending.snapshot, progress, trace);
      trace("complete", "Snapshot pendente entregue");
      return;
    }
    debug(
      "mosaico-sync",
      "attempt",
      "capturar membros",
      listId + " · proprietário confirmado",
    );
    trace("attempt", "Capturar membros");
    const members = await fetchMembers(listId, signal);
    debug(
      "mosaico-sync",
      "ok",
      "captura completa",
      listId + " · " + members.length + " membros",
    );
    trace("ok", members.length + " membros capturados");
    signal.throwIfAborted();
    if (account !== accountId()) throw Error("Conta alterada");
    debug(
      "mosaico-sync",
      "attempt",
      "upload snapshot",
      listId + " · " + members.length + " membros",
    );
    let audit: { added: number; removed: number; retained: number } | null =
      null;
    const nativeIds = new Set(
      members.map((m) => {
        if (!m.userId || !/^\d+$/.test(m.userId))
          throw Error("Membro sem identidade numérica");
        return m.userId;
      }),
    );
    try {
      const remote = await mosaicoPages<{ user_id: string }>(
        account,
        "/lists/" + listId + "/members",
      );
      if (
        remote.some(
          (m) => typeof m.user_id !== "string" || !/^\d+$/.test(m.user_id),
        )
      )
        throw Error("Identidade remota inválida");
      const cloudIds = new Set(remote.map((m) => m.user_id));
      const added = [...nativeIds].filter((id) => !cloudIds.has(id)).length;
      const removed = [...cloudIds].filter((id) => !nativeIds.has(id)).length;
      audit = { added, removed, retained: nativeIds.size - added };
      trace(
        "ok",
        "Comparação de IDs: +" +
          added +
          " / -" +
          removed +
          " · " +
          (nativeIds.size - added) +
          " mantidos",
      );
    } catch {
      trace(
        "warning",
        "Comparação remota indisponível; snapshot integral será enviado",
      );
    }
    signal.throwIfAborted();
    if (account !== accountId()) throw Error("Conta alterada");
    await uploadSnapshot(
      account,
      {
        listId,
        name: list.name,
        imageUrl: list.image,
        ownerId,
        members: members.map((m) => {
          if (!m.userId) throw Error("Membro sem identidade numérica");
          return {
            id: m.userId,
            username: m.handle,
            name: m.name,
            avatarUrl: m.avatar,
          };
        }),
      },
      progress,
      trace,
    );
    debug(
      "mosaico-sync",
      "ok",
      "sincronização confirmada",
      listId + " · " + members.length + " membros",
    );
    await save(
      "mosaico:audit:" + listId,
      {
        ...audit,
        available: audit !== null,
        at: Date.now(),
        count: nativeIds.size,
      },
      account,
    ).catch(() => trace("warning", "Auditoria não persistida"));
    trace("complete", "Sincronização concluída");
  } catch (error) {
    trace(signal.aborted ? "cancelled" : "error", String(error));
    throw error;
  }
}
