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
- API dev workflow at `6ddaa0c` succeeded; production workflow failed.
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

## Next action

Validate the restricted Orb domain branch, connect its private socket to
a dedicated server-side consumer with scoped authorization, and validate
live contracts and account/ownership before activation. Wire the Studio
resume control and authoritative active-account filtering. Rerun the full
VPS gates and confirm production deployment.
