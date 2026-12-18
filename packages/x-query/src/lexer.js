import { MAX_BLOCK_NODES } from "./operators.js";

/**
 * Tokenize an X search while retaining UTF-16 source offsets.
 * @param {string} input
 * @returns {Array<{value: string, start: number, end: number}>}
 */
export function tokenize(input) {
  const source = String(input ?? "");
  if (source.length > 8000) {
    throw new Error("Busca maior que 8.000 caracteres.");
  }
  const lexed = [];
  const re = /\s+|\(|\)|"(?:\\.|[^"\\])*"|[^\s()"]+|"/gu;
  let consumed = 0;
  for (const found of source.matchAll(re)) {
    if (found.index !== consumed) {
      throw new Error("Sintaxe de busca não reconhecida.");
    }
    consumed += found[0].length;
    if (!/^\s+$/.test(found[0])) {
      lexed.push({
        value: found[0],
        start: found.index,
        end: consumed,
      });
    }
    if (lexed.length > MAX_BLOCK_NODES * 3) {
      throw new Error("Busca tem muitos termos.");
    }
  }
  if (consumed !== source.length) {
    throw new Error("Busca contém caracteres não reconhecidos.");
  }
  return lexed;
}
