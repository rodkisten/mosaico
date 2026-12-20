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


## Observed contracts (2026-12-20)

- `listsManagementQuery`: GET, HTTP 200; variable keys: `count`, `cursor`, `__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider`, `__relay_internal__pv__replydownvoteenabledrelayprovider`, `__relay_internal__pv__brandpartnerlabelenabledrelayprovider`, `__relay_internal__pv__brandpartnerreviewenabledrelayprovider`, `__relay_internal__pv__composerv2enabledrelayprovider`, `__relay_internal__pv__xclientsfeaturestweetsportspostcontextenabledrelayprovider`, `__relay_internal__pv__timelineuserbioautotranslationrelayprovider`.
- `ListIdTitleQuery`: GET, HTTP 200; variable keys: `listId`, `__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider`.
- `ListByIdQuery`: GET, HTTP 200; variable keys: `listId`, `__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider`.
- `ListTimeline`: GET, HTTP 200; variable keys: `listId`, `count`, `cursor`, `__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider`, `__relay_internal__pv__replydownvoteenabledrelayprovider`, `__relay_internal__pv__brandpartnerlabelenabledrelayprovider`, `__relay_internal__pv__brandpartnerreviewenabledrelayprovider`, `__relay_internal__pv__composerv2enabledrelayprovider`, `__relay_internal__pv__xclientsfeaturestweetsportspostcontextenabledrelayprovider`, `__relay_internal__pv__timelineuserbioautotranslationrelayprovider`.
- `ListIdLayoutQuery`: GET, HTTP 200; variable keys: `listId`.
- `listMembersQuery`: GET, HTTP 200; variable keys: `listId`, `count`, `cursor`, `__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider`, `__relay_internal__pv__replydownvoteenabledrelayprovider`, `__relay_internal__pv__brandpartnerlabelenabledrelayprovider`, `__relay_internal__pv__brandpartnerreviewenabledrelayprovider`, `__relay_internal__pv__composerv2enabledrelayprovider`, `__relay_internal__pv__xclientsfeaturestweetsportspostcontextenabledrelayprovider`, `__relay_internal__pv__timelineuserbioautotranslationrelayprovider`.
- `listAddMemberSlotQuery`: GET, HTTP 200; variable keys: `cursor`, `userId`, `viewerId`, `__relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider`.
- `ListMemberAdd`: POST, HTTP 200; variable keys: `listId`, `userId`.
- `setListMembershipRemoveMutation`: POST, HTTP 200; variable keys: `listId`, `userId`.

The observed add and remove limits differ. Use live response headers, not fixed quotas. The registry is discovery evidence, not an authenticated execution transport. Keep execution disabled until a supported transport and ownership checks are verified.
