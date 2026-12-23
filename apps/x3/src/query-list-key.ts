export function queryListKey(account: string) {
  return ["query-list-catalog", account] as const;
}
