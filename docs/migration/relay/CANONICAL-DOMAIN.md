# Relay canonical domain

Canonical endpoint: https://relay.migos.club

Supported legacy endpoints:

- https://telegram.migos.club
- https://xtelegram-cf.migos.club

All three custom domains route directly to the existing
`xtelegram-cf` Worker without HTTP redirects.

## Compatibility

- Preserve all three Wrangler custom domains.
- Preserve authentication and infrastructure bindings.
- Preserve existing user-configured endpoints.
- Use the canonical endpoint for new integrations.
- Do not rewrite previously issued signed URLs.
- Preserve legacy test fixtures.

## Deployment

Repository: `rodkisten/mosaico`.
Application: `apps/relay`.

Validate all three domains after production deployment.
Credential rotation is a separate operation.
