# X3 · Relay integration checkpoint

Date: 2026-12-15

## Validation

- [x] TypeScript typecheck
- [x] 30 automated tests
- [x] Tailwind and esbuild compilation
- [x] Atlas GraphQL contract archive
- [x] Defensive Atlas collector
- [x] Relay endpoint discovery infrastructure
- [x] Relay list and user parsers
- [x] Drawer integration
- [x] Account-scoped local cache
- [x] ScriptCat installation on Prisma
- [x] Installed source SHA256 verification
- [x] Native profile lists navigation
- [x] Radix tab activation
- [x] Cached list rendering

## Browser evidence

- Installed candidate: v0.1.22
- Native list links observed: 102
- Cached lists displayed: 107
- Confirmed ownership: 0
- Remote Relay synchronization: pending verification
- Remote member pagination: pending verification
- Mutation contracts: pending verification

## Important limitations

This checkpoint is not a declaration of production readiness.

The installed candidate renders the drawer and cached lists.
Authenticated Relay requests still require browser validation.

Unknown ownership must never authorize mutations.
Historical GraphQL query IDs must not be hardcoded.

## References

- Atlas archive: docs/atlas/2026-12-15/
- Relay list contracts: 06d4bb0b
- Relay integration: adc461a6
- Next development phase: feat/x3-list-experience
