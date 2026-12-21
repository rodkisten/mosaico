# Relay migration security

## Credential handling

Runtime credentials must not be committed to the
monorepo or embedded in generated userscripts.

The original Relay configuration contained
previously exposed credentials. Production
activation requires coordinated rotation.

Three independent replacement secrets have been
prepared outside the repository.

The Telegram bot token requires separate rotation.

## Existing Mosaico findings

The baseline Gitleaks scan identified an existing
finding in the Prisma domain transport test.

This file is unchanged by the Relay migration.
Its classification remains a separate review item.

The old Relay credential also appears in existing
Mosaico defaults and generated userscript output.

These consumers must be updated before activating
the replacement production credentials.

## Release policy

No new secret findings are permitted.

Production deployment remains disabled until
credential rotation, Cloudflare permissions,
rollback preparation and consumer validation
are complete.
