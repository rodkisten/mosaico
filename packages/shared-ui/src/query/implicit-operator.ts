export function implicitOperator(
  previous: string,
  current: string,
): "AND" | "OR" | undefined {
  if (/^(AND|OR|NOT|\))$/i.test(current)) {
    return undefined;
  }

  if (/^(AND|OR|NOT|\()$/i.test(previous)) {
    return undefined;
  }

  return /^from:/i.test(previous) && /^from:/i.test(current) ? "OR" : "AND";
}
