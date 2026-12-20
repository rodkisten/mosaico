# Prisma executor status

## Checkpoint — 2026-12-20

- Provider hardening published: `6ddaa0cc459719cc3092078152480cb2d02f4d60`.
- Scoped membership requests, post-read account and lease checks, dispatch
  authorization and uncertain-response reconciliation.
- VPS API test job `884e9a1f-73ea-4c38-b7ea-021448d95f2f`: 29 tests passed
  (19 provider tests); migration and smart-list lease suites passed, exact
  SHA `6ddaa0c`.
- VPS verify job `04c49662-c1e4-4791-991c-b47ab1fa6884`: typecheck finished
  before lint failed on two unrelated Relay Studio errors. Full gate failed.
- Provider test formatting normalized using the repository Oxfmt on the VPS.
- API dev workflow at `6ddaa0c` succeeded; main validation failed.
- Orb main inspected: `f436c03e65baa3b1d8aa626aee2bd4d353ab2cfd`.
  Prisma health reports private CDP; session socket and Host Agent bridge
  allow session, navigation and capture operations, not list mutations.
- Production Prisma execution remains disabled. Do not expose arbitrary
  scripts or substitute the sanitized contract registry for authentication.

## Queue and X3

- Queue provider/ownership/cooldown migration published: `ff521d38ad8139e6b63b3d73f2668418f07af56f`.
- API tests at the exact SHA: 34 passed, migrations passed, scoped typecheck
  and formatting passed (jobs `60b83461-7a42-4806-98c7-d15e47ea0b8a`,
  `b215f582-21be-4b3b-81a3-efd277e32d71`,
  `f4c2a33d-b0c5-4711-8265-bfd5029b71f6`).
- X3 checkpoint, ownership and lease fencing published: `438c5757a11c9d1db71c6d966a013aee25d234da`.
- VPS at `370717f6e9f294e50b9c16348f8fde463c4f0507`: X3 typecheck passed
  and 308 tests passed (jobs `8e3ba7a8-45b1-4dde-ae78-27d6a2e48495`,
  `f73b6f38-876b-4a91-bf2d-1143336a49c0`). Full verify failed on
  concurrent Relay Studio lint errors, not on X3.
- Live Prisma registry health: 5 operations, 6 versions, no list operation
  observed in the retained registry page. Capture
  `3cee8522-deb0-47f6-8571-70830e71e3b9` returned null. The documented
  query IDs remain historical evidence, not live authorization.

## Studio and Prisma consumer

- Studio URL-backed list selection, navigable query chips and queue progress:
  `b91278aa38babc6ab6220927fdca949b9afeec79`.
- Queue consumer with lease, checkpoint and retry reconciliation:
  `6140aa693187c9d6b45541c7fbead25d593982da`.
- Dispatch-time API authorization and failed-operation resume:
  `1deb7a40fef03f60442e4318cc2a0a44202a6499`.
- VPS API tests at `1a08301d67746f4282c6a06739461cb68a408f95`:
  45 tests passed, both migration suites passed (job
  `ca2f880a-9cb8-4425-b0b9-1dffb7566c27`).
- Verify job `c577e79a-08c0-4e54-9f70-1593890476a8` reached Oxfmt
  with zero lint errors, but failed formatting. This commit normalizes
  the specific Prisma queue client with Oxfmt on the VPS.
- Latest successful production deploy is not confirmed. Prisma must
  remain disabled until authenticated transport and live contracts
  are verified. No live X mutation has been run.

## Current checkpoint — private domain and VPS consumer

- Studio resume action connected: `30aa939f58791d91c7a53f76ff92529cfc121a09`.
- Mosaico private domain adapter: `fca94ef7c7e8dc1f9e937d215589f39e8711c21c`.
- Mosaico one-shot Unix consumer: `729a34fbf1ac7613f5c85043b12105356b95cde7`.
- VPS typecheck **passed** at `729a34fb` (job
  `7f84a2a8-8905-4bbf-bc73-5830eedb7b4e`).
- VPS API tests **50 passed**, 9 files, both migration regression suites passed
  at the same SHA (job `840ffe5d-2c50-4603-84ee-a9193997f178`).
- Orb branch `feat/prisma-mosaico-list-domain`, published
  `1392540c8d57af95e27bab4147db4b325c8b2210`. Format, typecheck and test
  runner gates passed (typecheck `d8c16e62-9e7e-405f-9f3a-15b7e07a6d18`,
  tests `d69c13bf-1d23-463a-a35b-80fc0cc6aa21`); six focused local tests
  also passed. Not merged or activated on production.
- Private socket only; public HTTP bridge deliberately rejects the domain.
  Node consumer is explicit one-shot, disabled without a configured session and
  server-side token file. Do not schedule it until live validation.
- Global VPS verify `c9173ca9-07c5-438d-9d94-f434736179ff` failed Oxfmt
  across 67 files including concurrent work. Five integration-specific files were normalized with repository Oxfmt on
  the VPS in this commit; sync-panel was concurrently modified and preserved.
- X3 workflow `50629894196` succeeded at `30aa939`; Mosaico main workflow
  `50629894206` failed Validate workspace. Workflows at `729a34fb` were
  superseded/cancelled for main/X3; production deployment is not confirmed.

## Full workspace verification — 2026-12-20

- Last fully validated source: `63b74b16cb3c9cfb23b4e09de9759da78598ff1a`.
- VPS verify job `d83e4f0b-0b42-43a3-809c-8f50f6cf06a7`: succeeded.
  Typecheck, Oxlint (0 errors, 36 warnings), Oxfmt, 50 API tests,
  308 X3 tests, both migration regression suites passed.
- Workspace formatting normalized by the repository Oxfmt in separate
  commits with optimistic head checks; concurrent source edits preserved.
- CI validation `50631149945`: success.
- API dev deployment and anonymous security/health checks `50631149864`:
  success.
- X3 workflow `50631149972`: success.
- Studio dev publication explicitly dispatched as `50631356531` on main
  `c9bb199bb4421d35247e36bfb857b2a166fa2624`: success. Build, Worker
  publication and anonymous Cloudflare Access denial all verified.
- Production deployment is **not confirmed**. Existing Actions environments
  are only api-dev and studio-dev; the main push workflow validates but
  does not publish production. Host Agent rejected the remote Wrangler
  migration preflight. Do not repurpose dev credentials for production.
- The live Prisma contract registry still contains six non-list versions.

## Activation preflight

The currently deployed session service was healthy, but the live registry still
had six unrelated versions. An owned session was created and navigated to lists;
session-bound capture returned OPERATION_FAILED, and a raw-tab passive capture
recorded zero relevant entries. The capture and owned session were closed, leaving
the user's original tabs untouched. No mutation was attempted.

The one-shot executor now requires an explicit queued operation UUID, and
`prisma:check` verifies the selected environment, API auth and private socket
identity without claiming or mutating the queue. Both the VPS consumer and
Orb authorizer use a protected `mosaico-environment` file and separate token
files in the sidecar state directory. Development never targets production.

## Remaining rollout gates

1. Recover or re-observe the live list operation contracts in the current
   Prisma registry; the historical capture is no longer available in it.
   No guessed IDs or real test mutations have been used.
2. Verify separate secret provisioning and the session socket ACL on the
   actual VPS; merge/deploy the reviewed Orb branch and validate read-only
   identity/ownership with the live session before authorizing a copy.
3. Run an explicitly scoped end-to-end queue operation, verify rate limits,
   confirmation and restart/fallback behavior. Only then enable scheduling.
4. Source/destination Studio filtering still lacks authoritative active X
   account identity; API and X3 enforce ownership at execution, not merely UI.
5. Provision an authorized production deployment path and confirm the target
   Worker, D1 migration state and production deployment. No dev secret reuse.

## Activation validation update — 2026-12-20

- VPS typecheck succeeded at `b7cec4f0225b54787c8473c892974860cb72376f`
  (job `53dfafd9-045b-4e45-9ea5-3c8e3a43e588`).
- VPS API run at the same SHA succeeded: 52 tests, ten files, migration and
  smart-list lease regressions (job `1e23269a-5a28-4443-8f74-cdfa9fc8e375`).
- Orb private domain review: https://github.com/rodkisten/orb/pull/66.
  The explicit environment fix `7e3cfff402766e5c44cf4d98c7fa308785cc9a10`
  is published; Runner typecheck `30da5e67-5d9d-47b7-940d-616d8e6db7d8`
  and test `155e1c13-edda-4d2f-927b-2d6289b51d74` succeeded.
- CI shared formatter conflicted with the Orb repository formatter. The
  official patch workflow `50655241947` succeeded; the scoped six-file
  formatting commit `200158defade83991367161ee90eb058422f0029` is published.
  Runner typecheck and test succeeded and the shared formatter now passes.
- Sidecar status job `2ccc70e8-07c9-4f2e-9d09-40da43dc448c` passed on
  Orb `d1e339b`: zero active sessions or captures, six contract versions.
  The VPS Orb checkout has unrelated untracked files; preserve these and
  use a clean release checkout. No sidecar replacement or live mutation.

## Sidecar release — 2026-12-20

- Mosaico main CI `50655947636` passed at
  `8b2c9374a3c32b561e86c376d23391a2a36e203c` after restoring the format
  gate and fixing the validation script. No failures were suppressed.
- Orb PR #66 passed all checks and was merged at
  `80c9abef798514354d6a5ceb42d6d2bf75ebb1d2`.
- VPS Orb typecheck passed at that exact SHA (job
  `2d3ae487-c128-42b4-9947-83e4adf909dd`). Checkout fast-forwarded
  without collision; no unrelated local files were removed.
- Sidecar release succeeded at the same SHA (Host exec
  `ef2f1f18-44ea-4c1c-a9d6-f66a0e955339`). Health confirmed the new
  `mosaicoListDomain: false` and `mosaicoListEnvironment: null` fields.
- An owned session successfully started a filtered network capture before
  navigation. It recorded no list contracts; the semantic click then
  returned HTTP 422 OPERATION_FAILED. Capture and session were closed.
  Health again reports zero sessions and captures, six registry versions.
- The domain remains opt-in: provision the existing development API token
  into the protected state directory and explicitly select development.
  No available connector could securely recover the credential. Do not
  rotate the shared API secret or enable production to work around this.
- Live identity and membership contract validation, end-to-end copy, removal
  support, scheduling, and production publication remain incomplete.

## Development credential rotation — 2026-12-20

- User authorized rotation of the shared **development** credential.
  Production was not changed. Existing X3 dev clients must update their token.
- Orb provisioning script published at
  `b5d34625d2a73b16515e2b8923b5bc7d1852b8ef`; Runner typecheck and tests
  passed. VPS typecheck `2c9fb0cf-2ac4-478f-a31a-998b621215e0` passed at
  the same SHA. Four focused tests passed on the VPS (job
  `a9d7d9dc-d964-4bd6-9535-4b8f5c97a150`).
- Preflight `cee19e51-49c4-4190-aee6-0fbd68f1912d` verified both dev
  bindings and idle sidecar. Initial rotation updated both Workers but the
  immediate API probe returned 401. The pending secret was retained and the
  same rotation was resumed (job `99358685-8286-4a40-b532-773f68ae2879`).
  Authenticated API dev returned HTTP 200; both protected files were installed.
- Cloudflare confirmed active deployments for `mosaico-dev`
  (`566e891d-c5ee-4f0e-ab75-b196a11e8851`) and `mosaico-studio-dev`
  (`7295e168-502f-44f2-bcf1-4a729af52a98`). Studio's authenticated UI
  was not exercised. No secret value was logged or committed.
- Sidecar release `d4d28234-14ee-4c6d-8743-fc686c01f0f4` passed. Live
  health: `mosaicoListDomain: true`, `mosaicoListEnvironment: development`,
  zero sessions/captures and six registry versions.
- Canonical secret path: `~/.config/rod/secrets/mosaico-api-dev-token`.
  The sidecar uses its separately mounted protected copy. Live list contracts
  and an explicitly scoped end-to-end queue mutation remain unverified.
