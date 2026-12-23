# Relay Bot Gateway

Private local service for the Relay large-media transport.

## Current capabilities

- Authenticated GET /v1/health.
- Loopback-only listener on port 18083.
- Existing Telegram Bot API on port 18082.
- Bot identity verification using getMe.
- Private spool and free-space validation.
- No media submission or delivery endpoints.

## Configuration

Provide credentials through a protected runtime environment.

- RELAY_BOT_GATEWAY_TOKEN
- RELAY_BOT_TELEGRAM_TOKEN
- RELAY_BOT_SPOOL
- RELAY_BOT_GATEWAY_PORT (optional)

The spool must be owned by the service user, mode 0700,
with at least 3 GiB available.

Do not expose the Telegram Bot API directly.
The gateway must remain behind Cloudflare Access.

## Tests

    node --test apps/relay/gateway/server.test.mjs

## Startup

    node apps/relay/gateway/main.mjs

Runtime activation is intentionally deferred until
durable media ingestion and delivery fencing are ready.

The health endpoint does not send Telegram messages.

## Durable ingestion

- PUT /v1/jobs/:id/media
- GET /v1/jobs/:id
- Job IDs are lowercase 64-character hexadecimal values.
- Uploads require Content-Length, application/octet-stream
  and X-Media-SHA256.
- Only media above 50 MiB is accepted.
- Verified media is persisted before the ready state.
- Repeated identities never create another job.
- Interrupted receiving jobs are recovered at startup.
- Interrupted sending jobs become uncertain.

Run only one gateway process per spool directory.
Recovery must never run alongside an active uploader.

No Telegram delivery is performed by ingestion.
The gateway must not be activated before deployment
locking, delivery fencing and retention are configured.

## Asynchronous delivery

- POST /v1/deliveries accepts jobId, destination and presentation.
- GET /v1/deliveries/:id returns the durable delivery status.
- HTTP 202 means accepted, not sent.
- Identity is derived from the media job and destination.
- Presentation is immutable after submission.
- Interrupted sends become uncertain and are never replayed.
- The pump processes one delivery at a time.

The runtime remains disabled by default.

Do not enable RELAY_BOT_RUNTIME_ENABLED before installing
exclusive process locking, validating the local bot identity,
configuring storage retention and checking available disk.

The production Worker does not yet submit delivery jobs.
