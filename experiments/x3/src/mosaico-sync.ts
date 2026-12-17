import { accountId } from './list-cache';
import { mosaicoListCatalog, fetchMembers, resolveUser } from './list-api';
import { uploadSnapshot } from './mosaico-refresh';

export async function syncMosaicoList(
  listId: string,
  progress: (done: number, total: number) => void,
  signal: AbortSignal,
  catalog?: Awaited<ReturnType<typeof mosaicoListCatalog>>,
) {
  const account = accountId();
  if (!account) throw Error('Sessão indisponível');
  const lists = catalog ?? (await mosaicoListCatalog(signal));
  const list = lists.find((l) => l.id === listId);
  if (!list) throw Error('Lista ausente no catálogo: ' + listId);
  const ownerId =
    list.ownerId ?? (list.ownerHandle ? await resolveUser(list.ownerHandle, signal) : undefined);
  if (!ownerId) throw Error('Proprietário numérico não confirmado: ' + list.name);
  const members = await fetchMembers(listId, signal);
  signal.throwIfAborted();
  if (account !== accountId()) throw Error('Conta alterada');
  await uploadSnapshot(
    account,
    {
      listId,
      name: list.name,
      ownerId,
      members: members.map((m) => {
        if (!m.userId) throw Error('Membro sem identidade numérica');
        return { id: m.userId, username: m.handle, name: m.name, avatarUrl: m.avatar };
      }),
    },
    progress,
  );
}
