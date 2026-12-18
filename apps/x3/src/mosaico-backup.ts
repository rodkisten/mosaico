import { accountId, read, save, type List, type Member } from "./list-cache";
import { mosaicoRequest } from "./mosaico-client";

type Backup = {
  format: "mosaico-lists";
  version: 1;
  exportedAt: string;
  lists: unknown[];
  members: unknown[];
};
const numeric = (v: unknown): v is string =>
  typeof v === "string" && /^\d{1,30}$/.test(v);
const record = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error("Registro inválido");
  return v as Record<string, unknown>;
};
export function parseMosaicoBackup(raw: unknown) {
  const b = record(raw);
  if (
    b.format !== "mosaico-lists" ||
    b.version !== 1 ||
    !Array.isArray(b.lists) ||
    !Array.isArray(b.members)
  )
    throw Error("Backup incompatível");
  const lists = new Map<string, List>();
  const members = new Map<string, Member>();
  for (const value of b.lists) {
    const l = record(value);
    if (!numeric(l.id) || typeof l.name !== "string" || !l.name.trim())
      throw Error("Lista inválida");
    lists.set(l.id, { id: l.id, name: l.name });
  }
  for (const value of b.members) {
    const m = record(value);
    const p = record(
      typeof m.profile === "string" ? JSON.parse(m.profile) : m.profile,
    );
    if (
      !numeric(m.list_id) ||
      !lists.has(m.list_id) ||
      !numeric(m.user_id) ||
      p.id !== m.user_id ||
      typeof p.username !== "string" ||
      !/^[a-zA-Z0-9_]{1,15}$/.test(p.username)
    )
      throw Error("Membro inválido");
    const avatar =
      typeof p.avatarUrl === "string" &&
      p.avatarUrl.startsWith("https://pbs.twimg.com/profile_images/")
        ? p.avatarUrl
        : undefined;
    members.set(m.list_id + ":" + m.user_id, {
      listId: m.list_id,
      userId: m.user_id,
      handle: p.username,
      name: typeof p.name === "string" ? p.name : p.username,
      avatar,
    });
  }
  return { lists: [...lists.values()], members: [...members.values()] };
}
export async function exportMosaicoBackup() {
  const account = accountId();
  const backup = await mosaicoRequest<Backup>(account, "GET", "/backup");
  parseMosaicoBackup(backup);
  if (account !== accountId()) throw Error("Conta alterada");
  return new Blob([JSON.stringify(backup, null, 2)], {
    type: "application/json",
  });
}
// Import into a separate preview key. Never overwrite live membership.
export async function stageMosaicoBackup(raw: unknown) {
  const account = accountId();
  if (!account) throw Error("Sessão indisponível");
  const parsed = parseMosaicoBackup(raw);
  await save("mosaico:import-preview", parsed, account);
  return parsed;
}
export async function readMosaicoBackupPreview() {
  return read<ReturnType<typeof parseMosaicoBackup> | null>(
    "mosaico:import-preview",
    null,
  );
}

export async function importMosaicoBackup(
  raw: unknown,
  progress: (done: number, total: number) => void,
) {
  parseMosaicoBackup(raw);
  const backup = raw as Backup;
  const account = accountId();
  if (!account || !navigator.locks)
    throw Error("Sessão ou bloqueio indisponível");
  for (const value of backup.lists) {
    const list = record(value);
    if (!numeric(list.owner_id)) throw Error("Proprietário inválido");
  }
  for (const value of backup.members) {
    const member = record(value);
    if (
      typeof member.joined_at !== "number" ||
      !Number.isSafeInteger(member.joined_at) ||
      member.joined_at < 0
    )
      throw Error("Data de inclusão inválida");
  }
  return navigator.locks.request(
    "x3:mosaico:import:" + account,
    { ifAvailable: true },
    async (lock) => {
      if (!lock) throw Error("Importação em andamento");
      const total = backup.lists.length + backup.members.length;
      let done = 0;
      for (const kind of ["lists", "members"] as const) {
        for (let offset = 0; offset < backup[kind].length; offset += 80) {
          if (account !== accountId()) throw Error("Conta alterada");
          const batch = backup[kind].slice(offset, offset + 80);
          await mosaicoRequest(account, "POST", "/backup/import", {
            format: backup.format,
            version: backup.version,
            lists: kind === "lists" ? batch : [],
            members: kind === "members" ? batch : [],
          });
          done += batch.length;
          progress(done, total);
        }
      }
      await save("mosaico:import-preview", null, account);
    },
  );
}

export function downloadMosaicoBackup(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function shareMosaicoBackup(file: File) {
  if (!navigator.share || !navigator.canShare?.({ files: [file] })) {
    downloadMosaicoBackup(file);
    return;
  }
  await navigator.share({ files: [file], title: "Mosaico backup" });
}
