import { debug } from "./debug";
import { accountId, read, save } from "./list-cache";
import { mosaicoRequest } from "./mosaico-client";

export type MosaicoMember = {
  id: string;
  username: string;
  name?: string;
  avatarUrl?: string;
};
export type Snapshot = {
  listId: string;
  name: string;
  ownerId: string;
  description?: string;
  imageUrl?: string;
  members: MosaicoMember[];
};
type Refresh = {
  id: string;
  status: string;
  cursor: string | null;
  terminal: number;
  page_count: number;
};
type Pending = { snapshot: Snapshot; refreshId?: string };

export async function uploadSnapshot(
  account: string,
  snapshot: Snapshot,
  progress: (done: number, total: number) => void,
  trace?: (status: string, detail: string) => void,
) {
  if (!account || account !== accountId()) throw Error("Conta alterada");
  if (
    ![
      snapshot.listId,
      snapshot.ownerId,
      ...snapshot.members.map((m) => m.id),
    ].every((id) => /^\d{1,30}$/.test(id))
  )
    throw Error("Identidade numérica obrigatória");
  if (!navigator.locks) throw Error("Web Locks indisponível");
  return navigator.locks.request(
    "x3:mosaico:" + account + ":" + snapshot.listId,
    async () => {
      const key = "mosaico:pending:" + snapshot.listId;
      const existing = await read<Pending | null>(key, null, account);
      const pending: Pending = existing ?? {
        snapshot: {
          ...snapshot,
          members: [
            ...new Map(snapshot.members.map((m) => [m.id, m])).values(),
          ],
        },
      };
      const data = pending.snapshot;
      if (data.ownerId !== account || data.listId !== snapshot.listId)
        throw Error("Snapshot pertence a outra conta ou lista");
      for (const [index, member] of data.members.entries()) {
        if (
          !/^\d{1,30}$/.test(member.id) ||
          typeof member.username !== "string" ||
          member.username.length > 100
        )
          throw Error("Snapshot inválido: members." + index + ".identity");
        if (
          member.name !== undefined &&
          (typeof member.name !== "string" || member.name.length > 200)
        )
          throw Error("Snapshot inválido: members." + index + ".name");
        if (member.avatarUrl !== undefined) {
          try {
            if (
              typeof member.avatarUrl !== "string" ||
              member.avatarUrl.length > 2048
            )
              throw Error("URL inválida");
            new URL(member.avatarUrl);
          } catch {
            throw Error("Snapshot inválido: members." + index + ".avatarUrl");
          }
        }
      }
      const request = async <T>(
        method: "GET" | "POST" | "PUT",
        path: string,
        body?: unknown,
      ) => {
        if (account !== accountId()) throw Error("Conta alterada");
        const started = performance.now();
        trace?.("attempt", method + " " + path);
        debug(
          "mosaico-upload",
          "attempt",
          method + " " + path,
          "Lista " + data.listId,
        );
        try {
          const result = await mosaicoRequest<T>(account, method, path, body);
          debug(
            "mosaico-upload",
            "ok",
            method + " " + path,
            "Lista " +
              data.listId +
              " · " +
              Math.round(performance.now() - started) +
              "ms",
          );
          trace?.(
            "ok",
            method +
              " " +
              path +
              " · " +
              Math.round(performance.now() - started) +
              "ms",
          );
          return result;
        } catch (error) {
          debug("mosaico-upload", "error", method + " " + path, String(error));
          trace?.("error", method + " " + path + " · " + String(error));
          throw error;
        }
      };
      await save(key, pending, account);
      await request("PUT", "/lists/" + data.listId, {
        name: data.name,
        ownerId: data.ownerId,
        description: data.description ?? "",
        imageUrl: data.imageUrl,
      });
      if (!pending.refreshId) {
        const created = await request<Refresh>(
          "POST",
          "/lists/" + data.listId + "/refresh",
        );
        if (
          created.page_count !== 0 ||
          created.terminal ||
          created.cursor !== null
        )
          throw Error("Refresh remoto já iniciado; não sobrescrever staging");
        pending.refreshId = created.id;
        await save(key, pending, account);
      }
      const path = "/refresh/" + pending.refreshId;
      let state = await request<Refresh>("GET", path);
      const total = Math.max(1, Math.ceil(data.members.length / 80));
      if (state.status === "failed") throw Error("Refresh remoto falhou");
      if (state.status !== "complete") {
        while (!state.terminal) {
          const index = state.page_count;
          if (
            !Number.isInteger(index) ||
            index < 0 ||
            index >= total ||
            state.cursor !== (index === 0 ? null : "x3-" + index)
          )
            throw Error("Cursor remoto incompatível");
          await request("POST", path + "/pages", {
            cursor: state.cursor,
            nextCursor: index + 1 === total ? null : "x3-" + (index + 1),
            members: data.members.slice(index * 80, (index + 1) * 80),
          });
          state = await request<Refresh>("GET", path);
          if (state.page_count !== index + 1)
            throw Error("Progresso remoto inesperado");
          progress(
            Math.min(state.page_count * 80, data.members.length),
            data.members.length,
          );
        }
        if (state.page_count !== total) throw Error("Staging incompleto");
        await request("POST", path + "/complete");
      }
      const confirmed = await request<Refresh>("GET", path);
      if (confirmed.status !== "complete")
        throw Error("Servidor não confirmou conclusão");
      debug(
        "mosaico-upload",
        "ok",
        "snapshot confirmado",
        data.listId +
          " · " +
          data.members.length +
          " membros · " +
          confirmed.page_count +
          " páginas",
      );
      trace?.(
        "confirmed",
        data.members.length + " membros · " + confirmed.page_count + " páginas",
      );
      await save(key, null, account);
      progress(data.members.length, data.members.length);
    },
  );
}
