# Mosaico Studio

Experimental RSC foundation based on Jardim feat/rsc-lab at
`8b256b8775c138dbfa7ffda893522a00e5e779ac`. The Hono API remains independent.
No private data is loaded. The Studio Worker is not deployed.

## Local preview

From the workspace root, after installing dependencies:

```sh
pnpm build
pnpm typecheck
pnpm --filter @rodkisten/mosaico-studio exec vite preview --host 127.0.0.1 --port 4173
```

The protected Orb Machine Gateway exposes the VPS preview at
`https://machine-4173.migos.club`. Keep the listener on loopback and preserve
Cloudflare Access. The preview allows this exact hostname only.

## Validation

- CI passed on `d674bad32c1f503bff1a4c4b719fa1e94f067dd0` (run 49632937341).
- VPS preview returned HTTP 200; owner confirmed browser access on 2026-12-15.
- Explicit RSC payload and hydration checks remain pending.
- Vite/Cloudflare plugin and React type peer warnings remain unresolved.
