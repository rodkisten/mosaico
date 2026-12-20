# Prisma executor

Mosaico owns the durable operation queue. Prisma and X3 are execution
providers, not independent queues.

## Existing contract

- GET /v1/operations: discover pending operations.
- POST /v1/operations/:id/claim: atomically claim a 120-second lease.
- POST /v1/operations/:id/heartbeat: renew the lease.
- GET /v1/operations/:id/members: recover member checkpoints.
- POST /v1/operations/:id/members/:userId: record a member result.
- POST /v1/operations/:id/result: finalize or request retry.

All executor writes after claiming require the X-Operation-Lease header.
Use the existing server-side API authentication.

## Integration gates

1. Resolve the authenticated Prisma account and verify ownership of the
   destination list before mutations.
2. Claim an operation only when the provider is ready.
3. Reconcile existing membership before retrying uncertain mutations.
4. Skip completed member checkpoints.
5. Honor upstream rate limits and Retry-After. Never bypass restrictions.
6. Stop mutations immediately when the lease is lost.
7. Keep credentials server-side and redact upstream responses.
8. Preserve X3 compatibility; fallback must reacquire a lease rather than
   execute concurrently.
9. Report completion only after every member is confirmed complete.

## Rollout

The initial rollout is opt-in and disabled until the actual Prisma
transport contract, account identity and mutation capabilities are verified.
No speculative Prisma HTTP endpoints are assumed.

Tests must cover lease contention, account mismatch, rate limiting,
uncertain mutation outcomes, retries and provider fallback.
