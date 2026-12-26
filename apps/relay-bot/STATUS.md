# Status

- [x] Compose scaffold
- [x] Image build verified in CI; live runtime remains unverified
- [x] Staging 55 MiB upload and SHA-256 smoke test recorded
- [ ] Authenticated gateway
- [ ] Controlled production cutover

## Integration contract

Relay remains the sole resolver and metadata owner. Async delivery is the default, with explicit synchronous override. Reuse the D1 outbox and delivery queue, preserving the original validated payload. Route files above 50,000,000 bytes to the local bot, with distinct bot identity and shared delivery deduplication. Staging only; no production cutover.

Staging evidence: 55 MiB upload and local getFile SHA-256 verified; cold-cache retrieval not tested.

## Gateway regression coverage

- Authenticated HTTP gateway.
- Atomic job creation and duplicate suppression.
- Conflicting idempotency payloads return HTTP 409.
- Delivered and uncertain jobs survive process restart.
- Interrupted delivery is never automatically resent.
- Integration tests use an isolated mock Telegram API.

The gateway still requires reconciliation of interrupted jobs,
large-file transport integration, and production cutover validation.
