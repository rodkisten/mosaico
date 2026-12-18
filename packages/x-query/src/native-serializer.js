import { compileBlockTerm } from "./ast.js";

export function serializeNative(node, parent, inverted = false) {
  const negative = Boolean(node.not) !== inverted;
  if (node.kind === "term") {
    const value =
      node.type === "raw"
        ? node.value
        : compileBlockTerm({ ...node, not: false });
    return negative ? "-" + value : value;
  }
  const op = negative ? (node.op === "AND" ? "OR" : "AND") : node.op;
  const parts = [
    ...new Set(
      node.children
        .map((child) => serializeNative(child, op, negative))
        .filter(Boolean),
    ),
  ];
  const value = parts.join(op === "OR" ? " OR " : " ");
  return parts.length > 1 && parent && parent !== op
    ? "(" + value + ")"
    : value;
}
