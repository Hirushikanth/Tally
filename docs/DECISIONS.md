# Decisions

Architecture Decision Records (ADRs) for deliberate choices and divergences from
earlier plans or architecture docs. Each entry records the decision, context,
and consequences.

The remaining Phase 0 decisions (D1–D5, D7) are tracked in
[the v1.1 readiness plan](planning/FEATURE_READINESS_PLAN.md) and will be
recorded here during the Phase 2 documentation sweep.

---

## D6 — Recovery flow and enumeration posture

- **Status:** Accepted — 2026-12-16
- **Area:** Authentication, account recovery, member administration

### Context

The recovery flow uses security questions stored per user (bcrypt answer hashes
only) to issue a short-lived, single-use password reset token. Earlier code
validated only the submitted answers, so knowing one answer to one stored
question was enough to obtain a reset token. The question-lookup endpoint also
returns `{ found, questions }`, which discloses both whether an account exists
and the text of its recovery questions. Member invitations similarly look up an
account by email. Fully hiding account existence would require removing the
usable question-lookup flow and reworking member-invitation UX (for example,
email-based recovery and invitations).

### Decision

1. **Require every stored security question.** Recovery verification rejects
   partial answer sets, duplicate question IDs, and extra/unknown IDs, and
   compares the submitted set against the complete stored question set for the
   account. Verification failures return the same `401` response.
2. **Keep the usable question lookup.** `POST /auth/forgot-password` continues
   to return `{ found, questions }` for existing accounts and
   `{ found: false, questions: [] }` for unknown emails.
3. **Accept enumeration explicitly.** Account existence and recovery-question
   disclosure through `forgot-password` are an accepted trade-off for keeping
   the recovery UX simple and usable. These endpoints are **not** treated as
   non-enumerating controls, and no claim should say otherwise.
4. **Use a uniform add-member failure.** `POST /trips/:tripId/members` returns
   the same failure status and message for an unknown account and for an active
   member who is already in the trip. A successful add still proves that an
   account exists, but that is lower risk because the route requires trip
   `ADMIN` or above.
5. **Make reset-token consumption atomic.** A reset token is consumed with a
   conditional update inside the password-reset transaction, so concurrent
   redemption attempts cannot both succeed.

### Consequences

- A caller can determine whether an email has an account and, for existing
  accounts, read the stored security-question text. This is accepted for now.
- Recovery remains usable without an email provider or out-of-band delivery.
- Attackers still need every stored answer, not just one, to obtain a reset
  token.
- Rate limiting helps but does not make enumeration impossible (it is
  best-effort and in-memory per API instance).
- If public-user risk warrants stronger privacy later, revisit email-based
  password reset and remove or redesign the question-lookup response.
