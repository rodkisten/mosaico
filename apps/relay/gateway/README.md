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
