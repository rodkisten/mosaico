# X3 consolidation

X3 is the successor to RodX Studio. Migrate incrementally, preserving stored data and behavior until replacement is verified.

- Extract pure query, normalization and parsing functions before moving UI.
- Keep React views, persistence, network adapters and runtime lifecycle separate.
- Prefer small cohesive modules over arbitrary line limits.
- Each feature has an independent persisted toggle, bounded diagnostics and copyable redacted reports.
- No new runtime dependencies without a measured bundle-size justification.
- Lint and formatting are advisory; typecheck and build are mandatory.
- Preserve legacy storage until migration is verified.

First extraction: shared text utilities (tokens, account validation, inclusive dates and engagement bounds).

## Light DOM

The React tree mounts directly under `#x3-root`. Tailwind utilities use the `xthree:` prefix without Preflight; handwritten UI CSS uses native `@scope (#x3-root)`. The native dialog and Radix tabs remain in the same DOM tree. Future portals must target the X3 container (or the open dialog for modal content). Only intentional X feature markers may affect elements outside the root. Stable test IDs support sctl and Playwright. No storage migration is required.
