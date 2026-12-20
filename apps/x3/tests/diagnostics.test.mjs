import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDiagnostics, diagnosticMatches } from "../src/diagnostics.ts";
import { debug, snapshot, clearDebug } from "../src/debug.ts";

const event = (feature, status, query, detail, id = 1) => ({
  id,
  feature,
  status,
  query,
  detail,
  count: 1,
  time: "2026-12-20T09:00:00Z",
});

test("mutation stages collapse into a named operation with actionable cause", () => {
  const rows = [
    event(
      "mutation",
      "error",
      "uuid",
      "Likes · Error: Operação indisponível: Likes",
      3,
    ),
    event("mutation", "attempt", "uuid", "Fila: 12ms", 2),
    event("mutation", "queued", "uuid", "Likes · Aguardando fila"),
  ];
  const [item] = buildDiagnostics(rows);
  assert.equal(buildDiagnostics(rows).length, 1);
  assert.equal(item.title, "Likes");
  assert.equal(item.area, "relay");
  assert.equal(item.severity, "error");
  assert.equal(item.target, "relay");
  assert.equal(item.events.length, 3);
  assert.match(item.advice, /tela nativa/);
});

test("success does not turn previous trace stages into separate failures", () => {
  const rows = [
    event("mosaico-trace", "complete", "uuid", "Sincronização concluída", 3),
    event("mosaico-trace", "error", "uuid", "HTTP 500", 2),
    event("mosaico-trace", "queued", "uuid", "Iniciando sincronização"),
  ];
  const [item] = buildDiagnostics(rows);
  assert.equal(item.severity, "success");
  assert.equal(item.events.length, 3);
  assert.ok(diagnosticMatches(item, "HTTP 500"));
});

test("intermediate sync acknowledgment cannot imply successful completion", () => {
  const [item] = buildDiagnostics([
    event("mosaico-trace", "ok", "id", "50 membros capturados"),
  ]);
  assert.equal(item.severity, "activity");
});

test("rate limit advice discourages forced retries", () => {
  const [item] = buildDiagnostics([
    event("graphql", "error", "/i/api/graphql/abc/ListMembers", "HTTP 429"),
  ]);
  assert.equal(item.title, "ListMembers");
  assert.equal(item.area, "lists");
  assert.match(item.advice, /não force/);
});

test("snapshot validation errors give Mosaico-specific guidance", () => {
  const [item] = buildDiagnostics([
    event(
      "mosaico-trace",
      "error",
      "uuid",
      "Snapshot inválido: members.22.avatarUrl",
    ),
  ]);
  assert.equal(item.target, "mosaico");
  assert.match(item.advice, /rejeitou os dados/);
});

test("discovery misses are activity, not errors, and warning is separate", () => {
  const items = buildDiagnostics([
    event("graphql-bootstrap", "miss", "operation discovery", "", 2),
    event("relay", "warning", "remote-status", "referências remotas ausentes"),
  ]);
  assert.deepEqual(
    items.map((e) => e.severity),
    ["activity", "warning"],
  );
});

test("stable card identity survives insertion of newer events", () => {
  const row = event("graphql", "error", "Lists", "HTTP 500", 9);
  assert.equal(
    buildDiagnostics([row])[0].key,
    buildDiagnostics([event("storage", "ok", "save", "", 10), row])[1].key,
  );
});

test("diagnostic export removes common secrets from details and endpoints", () => {
  clearDebug();
  debug(
    "relay",
    "error",
    "https://example.com/?token=private-value&x=1",
    "Bearer secret-abcd; ct0=cookie-secret; auth_token=another-secret",
  );
  const serialized = JSON.stringify(snapshot());
  for (const secret of [
    "private-value",
    "secret-abcd",
    "cookie-secret",
    "another-secret",
  ])
    assert.ok(!serialized.includes(secret));
  assert.match(serialized, /redacted/);
  clearDebug();
});
