# X3 · The List Experience

> Native-first. Reactive. Fast. Beautiful.
>
> A complete list management experience inside X.

## 01 · Relay transport and discovery

- [x] Archive observed GraphQL contracts
- [x] Remove reliance on historical query IDs
- [x] Capture native endpoint metadata
- [x] Preserve Relay boolean flags
- [x] Validate endpoint origins and paths
- [x] Reject redirects
- [ ] Verify actual authenticated Relay requests
- [ ] Verify initial list management query without cursor
- [ ] Verify cross-origin API credentials and CORS
- [ ] Implement explicit HTTP 429 cooldown
- [ ] Respect Retry-After across all consumers
- [ ] Prevent duplicate concurrent requests
- [ ] Refresh expired operation contracts safely
- [ ] Prefer observed current endpoints over bundle candidates
- [ ] Remove obsolete active GraphQL operations
- [ ] Add transport-level regression tests

## 02 · Native list management

- [x] Dedicated Lists tab
- [x] Render locally discovered lists
- [x] Persist list cache in IndexedDB
- [x] Hide native discovery recommendations
- [x] Parse Relay list management responses
- [ ] Synchronize all available list pages
- [ ] Distinguish owned, subscribed and unknown lists
- [ ] Verify authenticated account identity
- [ ] Resolve owner handles to numeric identities
- [ ] Never infer ownership from an opaque GraphQL ID
- [ ] Preserve pinned lists and native ordering
- [ ] Add sorting by name, member count and recent activity
- [ ] Add compact search and filters
- [ ] Display last successful synchronization
- [ ] Distinguish cached, stale and verified data
- [ ] Provide native navigation fallback

## 03 · Members and subscribers

- [x] Relay member parser
- [x] Relay subscriber parser
- [x] Numeric identity validation
- [x] Cursor extraction and termination
- [x] Deduplication
- [x] Member resolver connected to drawer
- [ ] Validate member requests against live X
- [ ] Fetch complete member timelines
- [ ] Add members/subscribers switch
- [ ] Capture visible native members automatically
- [ ] Enrich members with IDs, names and avatars
- [ ] Merge DOM observations with API results
- [ ] Search by display name and username
- [ ] Preserve complete cached results on failed requests
- [ ] Display pagination progress
- [ ] Cancel obsolete requests when changing lists
- [ ] Prevent stale account data from entering the UI
- [ ] Validate empty and inaccessible lists

## 04 · Quick Add

- [ ] Verify current native add-member mutation contract
- [ ] Verify current user identity lookup contract
- [ ] Add native-looking "Adicionar a listas" action
- [ ] Support actions on profiles and tweets
- [ ] Open searchable multi-list picker
- [ ] Add to multiple confirmed owned lists
- [ ] Add to last successful list in one click
- [ ] Persist recent destination in IndexedDB
- [ ] Display per-list mutation results
- [ ] Prevent duplicate submissions
- [ ] Provide native fallback when mutation is unavailable
- [ ] Never retry ambiguous mutations automatically

## 05 · Copy members between lists

- [ ] Select individual members
- [ ] Select all filtered members
- [ ] Clear selection
- [ ] Choose one or multiple verified destinations
- [ ] Preview number of additions
- [ ] Confirm batch before execution
- [ ] Skip members already present in destination
- [ ] Execute bounded sequential mutations
- [ ] Display live progress
- [ ] Stop on rate limits
- [ ] Support cancellation between mutations
- [ ] Preserve partial success information
- [ ] Refresh affected destination caches
- [ ] Never remove members from source list

## 06 · Video timelines

- [x] Construct native list video search
- [ ] Add prominent "Ver timeline da lista" action
- [ ] Validate list search against current X behavior
- [ ] Default to native videos
- [ ] Exclude retweets by default
- [ ] Exclude replies by default
- [ ] Expose removable filter pills
- [ ] Preserve native X navigation
- [ ] Support optional filter customization

Default query:

    list:LIST_ID filter:native_video -filter:retweets -filter:replies

## 07 · Advanced search

- [ ] Consolidate advanced search workbench
- [ ] Support editable filter pills
- [ ] Support exact, all, any and excluded words
- [ ] Support hashtags and cashtags
- [ ] Support from, to and mentions
- [ ] Support list and language filters
- [ ] Support date ranges
- [ ] Support engagement thresholds
- [ ] Support media and native video filters
- [ ] Support replies and repost filters
- [ ] Preserve existing query parameters
- [ ] Persist search preferences
- [ ] Validate against current SearchByRawQuery behavior

## 08 · Native X improvements

- [ ] Verify Grok removal across supported routes
- [ ] Verify promoted content hiding
- [ ] Verify discovery recommendation removal
- [ ] Verify one-click native repost
- [ ] Keep repost behavior configurable
- [ ] Prevent duplicate injected controls
- [ ] Support SPA navigation and DOM recycling
- [ ] Preserve accessibility and native keyboard interaction

## 09 · Drawer and design system

- [x] React 19
- [x] Tailwind CSS 4
- [x] Radix Tabs
- [x] Native dialog integration
- [x] Backdrop pointer-origin protection
- [ ] Refine mobile-first drawer
- [ ] Validate outside-click dismissal
- [ ] Validate Escape and focus restoration
- [ ] Improve tab transitions
- [ ] Add compact list cards
- [ ] Add stacked avatars
- [ ] Add rounded status pills
- [ ] Add skeletons and progressive loading
- [ ] Add animated success and error states
- [ ] Add selection toolbar
- [ ] Add accessible progress indicators
- [ ] Avoid global CSS collisions with X
- [ ] Preserve native X visual language

## 10 · Persistence and concurrency

- [x] IndexedDB account-scoped storage
- [ ] Persist every feature toggle
- [ ] Persist synchronization metadata
- [ ] Persist verified ownership with expiration
- [ ] Revalidate ownership before mutations
- [ ] Prevent concurrent cache overwrites
- [ ] Coordinate automatic and manual synchronization
- [ ] Enforce minimum five-minute automatic sync interval
- [ ] Prevent hidden-tab background request storms
- [ ] Cancel requests on account changes
- [ ] Preserve existing user data during migrations

## 11 · Tweet capture

- [ ] Consolidate tweet capture infrastructure
- [ ] Persist captured tweets locally
- [ ] Preserve tweet identity and source context
- [ ] Avoid duplicate captures
- [ ] Validate media metadata handling
- [ ] Keep capture optional and configurable

## 12 · Testing and delivery

- [x] 30 automated tests at checkpoint
- [ ] Add real contract-shaped fixtures
- [ ] Add pagination and rate-limit tests
- [ ] Add account isolation tests
- [ ] Add mutation response validation tests
- [ ] Add IndexedDB concurrency tests
- [ ] Add drawer interaction tests
- [ ] Add full Prisma browser smoke suite
- [ ] Validate desktop and mobile layouts
- [ ] Validate all list features together
- [ ] Run typecheck on VPS before commits
- [ ] Run complete automated test suite
- [ ] Build deterministic userscript artifact
- [ ] Increment version for publication
- [ ] Verify ScriptCat installation
- [ ] Verify installed source hash
- [ ] Preserve rollback backup
- [ ] Publish final userscript
- [ ] Document supported and unsupported operations

## Acceptance criteria

The next release is complete when:

1. Native lists synchronize without hardcoded historical IDs.
2. Members can be fetched and searched inside the drawer.
3. Owned destinations are independently verified.
4. Quick Add and batch copy report confirmed mutation outcomes.
5. Video timeline and advanced search work through native X.
6. All preferences survive reloads and account switches.
7. Rate limits do not trigger retry storms.
8. The complete experience passes automated and Prisma tests.

## Development rules

- Prefer native observed contracts.
- Do not retain credentials or raw private payloads.
- Do not invent GraphQL query IDs.
- Do not authorize mutations using unverified ownership.
- Preserve IndexedDB data and native functionality.
- Validate on VPS before committing.
- Use atomic commits and skip CI during intermediate work.
- Publish only after end-to-end validation.
