# 🧩 Mosaico — strict delivery roadmap

This document is normative. Work in phase order; parallelize only independent tasks inside the current phase. Do not start the next phase until its gate is satisfied. Mark tasks complete only with reproducible evidence (commit, test output, deployment or smoke check). Record blockers instead of skipping tasks. Scope changes require explicit approval. All unchecked items are pending.

## M0 — Infrastructure and access

- [x] Provision production and development Workers.
- [x] Provision isolated D1 databases and DB bindings.
- [x] Attach custom domains.
- [x] Deploy minimal health bootstrap.
- [x] Create repository and SVG identity.
- [x] Confirm repository visibility and access policy with owner.
- [x] Verify both HTTPS health endpoints and D1 connectivity externally.
- [x] Inventory current Cloudflare configuration and document reproducible resource bindings (see `docs/infrastructure.md`).
- [x] Verify Orb and GitHub access (CI run 49686234958; Host Agent reachable).
      **Gate:** both environments independently healthy; access policy confirmed.

## M1 — Workspace foundation

- [ ] Scaffold pnpm workspace, TypeScript 7 latest, Hono API and TanStack Start/Vite Studio with verified React Server Components.
- [ ] Configure Cloudflare CLI, static assets and separate environment bindings.
- [x] Add @rodkisten/code-standards, latest Oxlint/Oxfmt, Vitest and CI using rodkisten/github reusable actions.
- [ ] Add Orb build/deploy pipeline, branch concurrency protection and rollback procedure.
- [ ] Add health/readiness checks, structured errors and Rustrak integration.
- [ ] Document local development and environment variables.
      **Gate:** clean install, lint, typecheck, tests and build on VPS; dev deploy verified.

## M2 — Inventory and contracts

- [ ] Inspect userscripts-cf X3 and Instagram Manager source at pinned revisions.
- [ ] Inventory existing features, storage keys, schemas, runtime, selectors, build and update URLs.
- [ ] Record parity matrix and authorized platform access boundaries.
- [ ] Define Zod contracts, stable platform/account IDs and versioned API.
- [ ] Define D1/Drizzle schema, indexes and reversible migration strategy.
- [ ] Define data retention, deletion and export policies.
      **Gate:** documented inventory, migration fixtures and approved data model.

## M3 — Identity and security

- [ ] Implement Studio authentication and device pairing.
- [ ] Implement scoped, expiring, revocable credentials and account isolation.
- [ ] Configure CORS, CSRF protections where applicable, rate limits and redacted logs.
- [ ] Ensure no platform session secrets enter server, telemetry or public bundles.
- [ ] Test cross-account denial, revocation and unauthenticated requests.
      **Gate:** security tests pass; no private endpoints exposed anonymously.

## M4 — Persistence API

- [ ] Implement preferences and account settings.
- [ ] Implement profiles, recent activity and saved searches.
- [ ] Implement lists and membership snapshots.
- [ ] Implement collections, post/media references and platform-specific extensions.
- [ ] Implement paginated reads, batch upserts, import/export and deletion.
- [ ] Publish typed SDK, OpenAPI and Scalar docs.
      **Gate:** schema migrations and CRUD/isolation tests pass in dev.

## M5 — Local-first sync

- [ ] Implement Dexie adapters and transactional persistent outbox.
- [ ] Implement bootstrap, push/pull cursors, idempotency and tombstones.
- [ ] Implement revisions, deterministic conflict handling and retry/backoff.
- [ ] Implement dry-run import, deduplication, backup and migration verification.
- [ ] Test offline edits, concurrent devices, retries and interruption recovery.
      **Gate:** no data loss or duplicate operations in sync fixtures.

## M6 — X3 integration

- [ ] Connect existing X3 to SDK behind a feature flag.
- [ ] Migrate preferences, lists, members, recent users and search presets.
- [ ] Preserve native UI integration, filters, quick-add and existing functionality.
- [ ] Verify initial server-rendered data and subsequent client updates where applicable.
- [ ] Validate real browser parity and rollback to local-only operation.
      **Gate:** existing X3 parity matrix passes; no destructive source changes.

## M7 — Instagram Manager integration

- [ ] Connect existing Manager to shared SDK and storage.
- [ ] Migrate only features and data confirmed in M2 inventory.
- [ ] Preserve collections, saved media references and existing authorized integrations.
- [ ] Validate browser parity, account isolation and offline behavior.
      **Gate:** Instagram parity matrix passes; X3 remains healthy.

## M8 — Studio

- [ ] Build mobile-first React UI with Mosaico identity and dark theme.
- [ ] Add overview, platform/account switcher, profiles, lists, collections and recents.
- [ ] Add global search, removable filter pills and URL-backed state.
- [ ] Add settings, sync status, device management and import/export.
- [ ] Add sanitized inspector and release views.
- [ ] Validate iPhone/Safari layout, accessibility and error states.
      **Gate:** end-to-end core flows verified on dev.

## M9 — Repository migration and releases

- [ ] Extract shared runtime, providers, UI and tooling without unnecessary rewrites.
- [ ] Move X3 and Instagram Manager into apps/userscripts.
- [ ] Preserve metadata, permissions, versioning and legacy update URLs.
- [ ] Build reproducible .user.js artifacts and publish changelogs.
- [ ] Test upgrade from existing installations and rollback.
- [ ] Retire old source only after verified migration and owner approval.
      **Gate:** both existing installations upgrade successfully without data loss.

## M10 — Ecosystem and production

- [ ] Integrate authorized Imagor/Vinyl media workflows.
- [ ] Integrate opt-in Jardim and existing Telegram workflows.
- [ ] Implement scoped Mosaico MCP with audited operations.
- [ ] Validate production migrations, backups, health, telemetry and rollback.
- [ ] Document operations, release process and remaining limitations.
      **Gate:** production acceptance with evidence for every feature; owner approval for cutover.

## Definition of done

For each task record: status, commit SHA, checks, environment, evidence and known limitations. Use atomic commits, [skip ci] for intermediate documentation changes where appropriate, and [deploy] only for validated releases. Never claim a deployment, test or migration succeeded without confirmation. Keep secrets and personal data out of Git. Do not add infrastructure without a documented requirement.
