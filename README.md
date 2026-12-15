<div align="center">
  <img src="assets/logo.svg" width="96" alt="Mosaico logo" />
  <h1>Mosaico</h1>
  <p><strong>Many pieces. One place.</strong></p>
  <p>Your personal, local-first social workspace.</p>
  <p><a href="https://mosaico.migos.club">Studio</a> · <a href="https://mosaico.migos.club/health">Health</a> · <a href="ROADMAP.md">Roadmap</a></p>
  <img src="https://img.shields.io/badge/Cloudflare-Workers-F38020" alt="Cloudflare Workers" />
  <img src="https://img.shields.io/badge/Hono-API-E36002" alt="Hono" />
  <img src="https://img.shields.io/badge/React-Studio-61DAFB" alt="React" />
  <img src="https://img.shields.io/badge/status-bootstrap-8b5cf6" alt="Bootstrap" />
</div>

## Vision

Mosaico brings the fragments of your social universe together: profiles, lists, collections, saved searches, preferences and recent activity. X3 and Instagram Manager remain independent browser clients of a shared platform. The browser owns authenticated platform interactions; Mosaico owns personal organization and synchronization.

**Status:** Cloudflare Workers, isolated D1 databases, bindings and custom domains have been provisioned. The deployed bootstrap exposes a health endpoint; application code, authentication, Studio and migrations are planned, not implemented. External health verification remains pending.

## Architecture

```mermaid
flowchart TD
  X[X3 userscript] --> SDK[Shared SDK and sync]
  IG[Instagram Manager] --> SDK
  Studio[React Studio] --> SDK
  SDK --> API[Hono Worker]
  API --> DB[(D1)]
  X --> XL[(Local Dexie)]
  IG --> IL[(Local Dexie)]
  API -. future .-> Orb[Orb]
  API -. future .-> Rustrak[Rustrak]
  API -. future .-> Media[Imagor / Vinyl]
  API -. future .-> Jardim[Jardim]
  API -. future .-> MCP[Mosaico MCP]
```

## Capabilities

| Module      | Planned scope                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------- |
| Preferences | Per-account toggles, themes, filters, runtime settings                                                        |
| X3          | Native lists, members, quick add, saved searches, native video filters, UI enhancements                       |
| Instagram   | Existing Manager capabilities, collections, saved media and profile organization, subject to source inventory |
| Profiles    | Stable platform IDs, usernames, avatars, tags and recent visits                                               |
| Collections | Private cross-platform collections of references to posts and profiles                                        |
| Search      | Global search, removable filter pills, saved queries and URL-backed state                                     |
| Sync        | Offline-first Dexie, persistent outbox, incremental cursors, idempotency, revisions and conflict handling     |
| Studio      | Mobile-first dashboard, account switcher, list and collection management, import/export and device management |
| Inspector   | Sanitized operation metadata, query IDs, selector diagnostics and runtime health                              |
| Releases    | Versioned userscript builds, changelogs and backward-compatible update URLs                                   |

## Stack

Hono, TypeScript, Cloudflare Workers Static Assets, D1, Drizzle, Zod, Hono RPC, OpenAPI/Scalar, React 19, Vite, TanStack Router and Query, Tailwind v4, shadcn/ui, Radix, Dexie, pnpm workspaces and Vitest.

```text
apps/
  api/                 Hono routes and services
  studio/              React dashboard
  userscripts/
    x/                 X3
    instagram/         Instagram Manager
packages/
  core/                Shared domain logic
  database/            Drizzle schemas and migrations
  contracts/           Validated API and sync contracts
  sdk/                 Typed client
  sync/                Outbox and reconciliation
  runtime/             Browser lifecycle and event bus
  storage/             Local persistence
  ui/                  Shared components
  inspector/           Sanitized diagnostics
  providers/
    x/
    instagram/
tooling/
assets/
```

## Infrastructure

| Environment | Worker      | Database       | URL                            |
| ----------- | ----------- | -------------- | ------------------------------ |
| Production  | mosaico     | mosaico-db     | https://mosaico.migos.club     |
| Development | mosaico-dev | mosaico-db-dev | https://dev.mosaico.migos.club |

One Worker per environment serves API and Studio assets. No KV, R2, Queues or Durable Objects until a concrete requirement justifies them.

## Ecosystem

| Project        | Planned integration                                   |
| -------------- | ----------------------------------------------------- |
| Orb            | Build, deploy, CI and VPS validation                  |
| Rustrak        | Privacy-safe errors, release metadata and diagnostics |
| Imagor         | Authorized avatar and thumbnail processing            |
| Vinyl          | Visual atmosphere and palette integration             |
| Jardim         | Explicitly selected collection and post references    |
| Telegram Relay | Opt-in sharing, if supported by existing Manager      |
| Mosaico MCP    | Scoped, authenticated access to personal data         |

## Security and data ownership

- Never upload platform cookies, session tokens, authorization headers or raw authenticated request bodies.
- Authenticate the Studio and pair devices with scoped, revocable credentials; keep credentials out of page context and public builds.
- Scope every record to its owner, platform and account; use immutable platform IDs.
- Collect only necessary, authorized data; respect platform terms and access restrictions.
- Support deletion, export, retention controls and account isolation.
- Keep production and development data separate; no secrets or personal records in this repository.

## Development and delivery

The [strict roadmap](ROADMAP.md) is the source of truth. Complete each gate in order, record evidence, and do not silently skip or mark unverified work complete. Use atomic commits, typecheck and tests on the VPS, and deploy only after passing checks. Preserve existing userscript functionality and update URLs during migration.

Local setup commands will be documented when the workspace is scaffolded.

<div align="center"><sub>Every connection is a piece. Every piece belongs somewhere.</sub></div>
