# Access policy

Owner decision, 2026-12-15: the source repository remains public. Studio is protected by Cloudflare Access. Capture and sync API routes are reachable without interactive Access login; this is not authorization to expose private data anonymously.

Proposed route boundaries (implementation pending):

- `/health`: anonymous, minimal readiness only.
- `/api/v1/capture/*` and `/api/v1/sync/*`: device credentials, account isolation, scoped authorization, rate limits and redacted logs. No interactive Access challenge.
- Studio and administrative routes: Cloudflare Access with server-side identity verification and application authorization.

Device pairing, revocation and negative authorization tests must pass before private data endpoints are enabled. Never store platform session cookies or tokens. Keep production and development isolated. No Access policies were deployed by this documentation change.

Evidence: owner-confirmed public repository and Access architecture; VPS HTTPS smoke checks reported database ok for both environments, development version 91a6dceb-a811-44ff-8b4a-cabe2f80c0ce. Runner checkout remains unresolved; Host Agent checkout succeeded.
