export function recordSearch(query: string, sort: string) {
  try {
    const token = localStorage.getItem("mosaico.search.memory.token");
    if (!token || !query.trim()) return;
    void fetch("/api/memory/history", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, sort }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Search navigation must remain available without memory.
  }
}
