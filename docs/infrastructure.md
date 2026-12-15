# Infrastructure inventory

Configuration source: `apps/api/wrangler.jsonc` at 0edfcf500618fdb9c381576b4fa3d9f55239b456. Wrangler 4.173.1, pnpm 12.0.0. Both environments use binding `DB`, custom domains and disabled workers.dev routes.

| Environment | Worker      | Domain                 | D1 database    | Database ID                          |
| ----------- | ----------- | ---------------------- | -------------- | ------------------------------------ |
| Production  | mosaico     | mosaico.migos.club     | mosaico-db     | 642792cd-f2f4-4833-9370-21417db0844f |
| Development | mosaico-dev | dev.mosaico.migos.club | mosaico-db-dev | 37d249aa-fb44-4f06-bc96-7d043839bb68 |

## Reproduce development

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @rodkisten/mosaico-api exec wrangler deploy --env dev
curl -fsS https://dev.mosaico.migos.club/health
```

Use authorized Cloudflare credentials outside Git. Production deploy is deliberately excluded. The dev deployment reported version 91a6dceb-a811-44ff-8b4a-cabe2f80c0ce, 3 passing tests, 135.54 KiB gzip, and database ok. Production bootstrap also reported database ok. Evidence is from owner-provided VPS logs, not an independent live account audit. No schema migration or Access policy has been applied.

## Open gates

Runner typecheck retry: 8d95292a-b136-4275-8ca3-29d8ed4036ca; completion not yet confirmed. GitHub publication works through Orb. Host Agent command allowlist blocks direct Wrangler deploy and git add. Do not mark isolated Runner validation complete until a successful result is recorded.
