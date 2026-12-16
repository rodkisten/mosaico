export function tokens(source: string) {
  return source.match(/\s+|\(|\)|"(?:\\.|[^"\\])*"|-?[\w_]+:(?:"(?:\\.|[^"\\])*"|[^\s()]+)|[^\s()]+/gu) ?? [];
}

export function listSelection(source: string) {
  const parts = tokens(source);
  const lists = parts.filter(t => /^list:\d+$/i.test(t));
  const complex = parts.some(t => /^(?:OR|NOT|\(|\))$/i.test(t) || /^-list:/i.test(t));
  return { id: lists.length === 1 && !complex ? lists[0].slice(5) : '', editable: lists.length === 1 && !complex };
}

export function replaceList(source: string, id: string) {
  if (!/^\d+$/.test(id) || !listSelection(source).editable) throw Error('Ambiguous list query');
  return tokens(source).map(t => /^list:\d+$/i.test(t) ? 'list:' + id : t).join('');
}

export function tokenColor(token: string) {
  if (/^-|^NOT$/i.test(token)) return '#f87171';
  if (/^(AND|OR)$/i.test(token)) return '#c084fc';
  if (/^"/.test(token)) return '#4ade80';
  if (/^#/.test(token)) return '#38bdf8';
  if (/^@/.test(token)) return '#fbbf24';
  if (/^\w+:/.test(token)) return '#60a5fa';
  if (/^[()]$/.test(token)) return '#a78bfa';
  return 'inherit';
}
