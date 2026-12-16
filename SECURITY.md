# Security Policy

## Reporting a vulnerability

Please report security issues privately — **do not open a public issue**.

- **Email/GitHub security advisory:** open a
  [private vulnerability report](https://github.com/Hirushikanth/Tally/security/advisories/new)
  on GitHub. Include:
  - affected endpoint / file / component,
  - a minimal reproduction, and
  - suspected impact.
- **Encrypted details are not required**, but if you send secrets or a PoC,
  prefer the private channel over email.

You can expect an initial reply within 3 business days and a fix strategy
shortly after.

## Reporting obligations

- Never put real credentials, tokens, or a populated `.env` in an issue, PR,
  log, or gist.
- When reporting a suspected leak, reference the exact repo and the advice
  above; secrets in the live environment are rotated, not cleaned in place.

## Supported / maintained

| Environment | Status |
|---|---|
| `main` (production) | Supported — releases are cut from here |

Production runs from `main`. Older tags are not patched individually.

## Preferred fix path

1. A private report → a fix on `main` → a patch release.
2. The patch ships through the same pipeline (CI → deploy) the rest of the
   releases do.

## Recovery flow and accepted enumeration (D6)

Password recovery uses per-account security questions:

- Verification requires **all** stored security questions for the account.
  Partial answer sets, duplicate question IDs, and extra/unknown IDs are
  rejected, and answers are compared against the complete stored set (failed
  verification returns `401`).
- Password reset tokens are single-use and consumed atomically, so a token
  succeeds exactly once even under concurrent redemption.
- Public recovery endpoints (`/auth/forgot-password`,
  `/auth/verify-answers`, `/auth/reset-password`) do not trigger the frontend
  session-expiry redirect; failed verification is shown inline on the recovery
  page.

**Accepted trade-off:** `POST /auth/forgot-password` intentionally returns
`{ found, questions }` so an existing account receives its real recovery
question text and an unknown email receives `{ found: false, questions: [] }`.
This means unauthenticated callers can probe account existence and read
security-question text. That enumeration/disclosure is accepted in
[Decision D6](docs/DECISIONS.md) to keep the recovery UX usable; do not describe
these responses as hiding account existence.

Adding a member (`POST /trips/:tripId/members`, trip `ADMIN` or above) returns
a uniform failure message for unknown accounts and existing active members.
A successful add still proves account existence; this is accepted as lower risk
because the route is restricted to trip admins (D6).

## Hardening context

For what the project does about attacks, see `docs/planning/PRODUCTION_HARDENING.md`
(Helmet/CORS/rate limiting/Prisma error mapping, refresh-token rotation,
DB-enforced financial invariants). For the invariants themselves, see
`docs/accounting/ACCOUNTING.md`. Deliberate trade-offs and divergences are
recorded in [docs/DECISIONS.md](docs/DECISIONS.md).