# Relay production cutover

## Production resources

- Worker: xtelegram-cf
- Domain: telegram.migos.club
- D1: xtelegram
- R2: x-repost-media
- Queue: relay-delivery

## GitHub environment

- Environment: relay-production
- Secret: CLOUDFLARE_API_TOKEN
- Variable or secret: CLOUDFLARE_ACCOUNT_ID

Repository variables:

- RELAY_PRODUCTION_ENABLED
- RELAY_AUTO_DEPLOY

Keep production activation disabled until cutover.

## Required runtime secrets

- RELAY_TOKEN
- TELEGRAM_BOT_TOKEN
- GITHUB_WEBHOOK_SECRET
- NOTIFICATION_API_TOKEN

Rotate previously exposed credentials and coordinate
the corresponding client configuration changes.

## Cutover checklist

1. Validate the migration branch.
2. Confirm remote resources and current deployment.
3. Configure GitHub production credentials.
4. Prepare D1 recovery and Worker rollback.
5. Coordinate runtime credential rotation.
6. Disable the old deployment workflow.
7. Wait for outstanding old deployments.
8. Merge the migration into main.
9. Enable the new production workflow.
10. Dispatch the first deployment manually.
11. Verify authenticated endpoints and clients.
12. Enable automatic deployment if desired.
13. Archive the original repository.

Never archive the original repository before
successful production validation.
