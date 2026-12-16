# Infrastructure inventory

Audited 2026-12-15 using Cloudflare API and Orb. No resources were modified.

| Environment | Worker        | Domain                   | D1 binding `DB`                        |
| ----------- | ------------- | ------------------------ | -------------------------------------- |
| Production  | `mosaico`     | `mosaico.migos.club`     | `642792cd-f2f4-4833-9370-21417db0844f` |
| Development | `mosaico-dev` | `dev.mosaico.migos.club` | `37d249aa-fb44-4f06-bc96-7d043839bb68` |

Both custom domains are enabled; compatibility date is 2026-12-15. The D1 IDs match `apps/api/wrangler.jsonc`. Development has the `ENVIRONMENT` binding; production bootstrap does not yet have it. The Studio Worker `mosaico-studio-dev` is configured in Git but Cloudflare returns 404. No Mosaico-specific account-level Access application was found; zone-level and wildcard coverage still require verification. Do not expose private Studio data before authentication is verified.

## Studio Access

The development hostname `studio-dev.mosaico.migos.club` has a dedicated Access application (`e892c7b5-5b79-4671-a10b-fe57b5c75e12`) with an owner-only allow policy and 24-hour session. The Studio Wrangler configuration targets this hostname with public preview URLs disabled. Deployment and anonymous denial smoke tests are still pending. API hostnames remain separate.

## Studio development deployment evidence

On 2026-12-16, the VPS build and Wrangler dry run succeeded at `bbb8706`. Wrangler uploaded `mosaico-studio-dev` version `3b27f249-d1d3-492d-81b5-ba47c304e72f` with 100% traffic, 304.98 KiB compressed upload and 25 ms reported startup time. The custom domain returned HTTP 302 to the configured Cloudflare Access login for an anonymous request. Authenticated rendering and hydration remain unverified. Deployment was manual on the VPS; automated deployment and rollback remain pending.

## Reproduction

Use the existing Wrangler configuration, with `--env dev` for development and no environment flag for production. Never substitute production D1 IDs into development. Validate Worker settings and custom domains through the Cloudflare API before deployment. Keep credentials outside Git. Deployment and rollback automation remain pending.

## Evidence

- Orb Host Agent reachable; GitHub repository read/write verified.
- Workspace validation and RSC build passed on VPS; remote CI passed at `ec783f14a1f3ee33f6f599094db78df217a0ad18`: https://github.com/rodkisten/mosaico/actions/runs/49686234958.
- Live Studio hydration, Access enforcement and current external health checks remain to be verified. M0 gate remains open.
