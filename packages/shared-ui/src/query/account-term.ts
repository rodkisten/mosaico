export function accountTerm(term: string) {
  const match = /^(-?)(from:|to:|@)([a-z0-9_]{1,15})$/i.exec(term);
  if (!match) return null;
  const role = match[2].toLowerCase();
  return {
    negative: match[1],
    handle: match[3],
    role,
    label:
      role === "from:"
        ? "Publicado por"
        : role === "to:"
          ? "Resposta para"
          : "Menção a",
  };
}
