# List Manager API

Development: https://dev.mosaico.migos.club/v1

All endpoints require Authorization: Bearer LISTS_API_TOKEN. Never commit the token or expose it in browser bundles. Studio uses a server-side proxy; Cloudflare Access protects the Studio hostname.

## Capture protocol

PUT /lists/:id saves name, ownerId and description. POST /lists/:id/refresh creates or returns an active refresh. GET /refresh/pending returns work. POST /refresh/:id/pages accepts cursor, nextCursor and up to 80 members (id, username, optional name and avatarUrl). Start with null cursor; null nextCursor marks the final page. POST /refresh/:id/complete atomically reconciles membership and history. POST /refresh/:id/fail discards staging without modifying current membership. GET /refresh/:id returns progress.

## Reads and operations

GET /lists, GET /lists/:id, GET /lists/:id/members?after=ID, GET /users, GET /backup and GET /operations expose saved data. Users include related list IDs. POST /operations accepts sourceListId, targetListId and up to 80 userIds. The X3 adapter must claim with POST /operations/:id/claim, execute on X, report complete or failed with POST /operations/:id/result, then refresh the destination. A queued operation does not modify X or local membership.

## Backup

GET /backup returns version 1 of the Mosaico format with lists and members. Native X3 import compatibility is not yet verified. Do not treat this export as a native X3 backup until the adapter is implemented.

## Verified development deployment

Worker version `ed3d5d93-55aa-47e1-8bf7-d2a159da48c2` deployed on 2026-12-16. Both D1 migrations applied; health returned database ok, authenticated list read returned an empty array, and unauthenticated list read returned HTTP 401. Shared secret configured on API and Studio. No production deployment performed.

## Deployment

Apply both SQL migrations to the development D1 database before publishing the API. Configure LISTS_API_TOKEN as a Worker secret. Configure the same secret on Studio if using the server proxy. Never reuse the Cloudflare deployment token. Production is a separate environment.

Current limitations: shared owner credential, bounded catalog and user reads, no operation lease recovery, no native X3 adapter yet.

## X3 integration (candidate migration 0003)

All requests use Authorization: Bearer <mosaico-token>. Never send X cookies, passwords or session tokens. Use GM_xmlhttpRequest for cross-origin calls. Keep the Mosaico credential in private userscript storage.

### List metadata

PUT /lists/:id accepts name, ownerId, description, optional imageUrl, ownerProfile (id, username, optional name/avatarUrl), following and pinned. Missing optional fields preserve stored values. Reads expose snake_case database fields; owner_profile is JSON text, flags are 0/1/null.

### Pagination

GET /lists?limit=100, /users?limit=100 and /operations?limit=100 return {items,nextCursor}. Pass the returned cursor as URL-encoded after until null. Legacy requests without parameters return bounded arrays. IDs are opaque strings, not JavaScript numbers. Member reads retain the existing cursor envelope.

### Refresh

POST /lists/:id/refresh returns the active job. GET /refresh/:id provides cursor, terminal and page_count. POST /refresh/:id/pages accepts {cursor,nextCursor,members}, at most 80 members. Retry identical pages after transport errors; divergent content for the same cursor returns 409. Resume using the persisted cursor. Complete only after terminal page acceptance. POST /refresh/:id/complete is idempotent; reconciliation and history are atomic. GET /refresh-history returns the latest 100 jobs. Never submit a terminal page after an incomplete X capture.

### Operation worker

Poll GET /operations?limit=100; claim pending or expired running jobs with POST /operations/:id/claim. The response includes lease_token and lease_until. Send X-Operation-Lease on heartbeat, member result and final result requests. Lease duration 120 seconds, renew every 30 seconds. GET /operations/:id/members returns per-member state. Skip completed members; check actual X membership before repeating uncertain writes. POST /operations/:id/members/:userId accepts {status:"complete"|"failed",detail?}. POST /operations/:id/result accepts {status,detail?,retry?}. Completion requires all members complete. Failed operations can request retry; maximum five claims. Refresh the destination after execution. A 409 means stop and reacquire work, not continue with a stale lease. Legacy result callers must upgrade to the lease protocol.

### Backup

GET /backup returns mosaico-lists version 1. POST /backup/import accepts the same envelope in batches of at most 80 total list/member records. Import lists before members, preserves existing records, validates profile IDs, and does not perform writes on X. Profile can be JSON text or object. Native X3 conversion still requires verification. Owner profile round-trip is not yet implemented.

### Deployment status

Migration 0003 is additive and must be applied before the candidate Worker. This section describes worktree code, not a verified deployment. Typecheck, concurrency tests and deployment remain pending.
