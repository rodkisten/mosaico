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
