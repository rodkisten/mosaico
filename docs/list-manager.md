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
