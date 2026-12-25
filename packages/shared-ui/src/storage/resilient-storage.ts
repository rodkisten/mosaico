type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem" | "removeItem">;

export function createResilientStorage() {
  const memory = new Map<string, string | null>();
  const dirty = new Set<string>();

  return {
    read(key: string, storage?: StorageReader) {
      if (dirty.has(key)) {
        return memory.get(key) ?? null;
      }

      try {
        const value = (storage ?? localStorage).getItem(key);
        memory.set(key, value);
        return value;
      } catch {
        return memory.get(key) ?? null;
      }
    },

    write(key: string, value: string | null, storage?: StorageWriter): boolean {
      memory.set(key, value);

      try {
        const target = storage ?? localStorage;
        if (value === null) {
          target.removeItem(key);
        } else {
          target.setItem(key, value);
        }
        dirty.delete(key);
        return true;
      } catch {
        dirty.add(key);
        return false;
      }
    },
  };
}
