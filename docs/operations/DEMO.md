# Public Demo Runbook

Tally ships a seeded, publicly documented, **read-only** demo account (decision
L-3). The demo exists so a visitor — or a reader of the README — can open a
richly populated ledger without creating an account.

## What the demo is

| Item | Value |
|---|---|
| Email | `demo@tally.app` (override: `DEMO_EMAIL`) |
| Password | `DemoOnly2026` (override: `DEMO_PASSWORD`) |
| Trip | `Kandy Weekend — demo` (LKR) — archived, therefore **read-only** |
| Members | Demo user (OWNER) + 4 stand-in users: Nimal (ADMIN), Kasun (MEMBER), Amaya (MEMBER), Tharindu (VIEWER) |
| Events | 4 shared expenses (multi-payer EQUAL and PERCENTAGE; Food, Stay, Transport, Activities categories), 1 loan, 1 repayment, 1 partial refund (within the D5 cumulative cap), 1 settlement, 1 admin adjustment |
| End balances | 3 non-zero members (both owes and is owed visible); 2 settle-up suggestions; per-event and per-trip zero-sum |
| Access | Archived trip (`TripStatus.ARCHIVED`) — read-only for **everyone**, including the demo user (D4) |

The credentials above are **public by design and non-production**. They are not
committed as secrets — the public demo credential is a product decision, not a
leaked secret. The account contains no personal or sensitive data, and the
archived trip removes every write surface through the API (`409` on write
attempts).

### Account recovery

The demo user is seeded through the same logic as `AuthService.register`:
bcrypt-hashed password (12 rounds) and two bcrypt-hashed security questions.
The recovery questions and answers are public so a changed demo password cannot
lock visitors out:

| Question | Answer |
|---|---|
| Which city is the demo trip named after? | `Kandy` |
| What is this public account for? | `Demo` |

If someone changes the password, use the normal **Forgot password** flow with
those answers to reset it back to `DemoOnly2026`. Answers are normalized like
the app does (trimmed, lower-cased).

## Seeding

The script is `backend/scripts/seed-demo.ts`; the seeding logic lives in
`backend/src/demo-seed/seed-demo.ts` so tests can call it directly. The script
reuses the pure posting-engine functions for every event and persists
`BusinessEvent` + `Posting[]` in the same atomic transaction shape as
`EventsRepository` — no hand-rolled amounts. Database triggers still validate
everything; an invariant violation fails the seed loudly and rolls back.

`tsx` is a backend devDependency used only to run the TypeScript seed script:
Node 24's native type stripping cannot resolve the posting engine's extensionless
internal imports. No runtime dependency was added.

### Locally

Prerequisites: Node 24 (`nvm use`), dependencies installed, local Postgres
migrated (`pnpm --filter backend exec prisma migrate deploy`), and
`backend/.env` pointing `DATABASE_URL` at the local database.

```bash
pnpm --filter backend seed:demo            # seed (no-op if already seeded)
pnpm --filter backend seed:demo --recreate # additive reset: new dated trip
```

Overrides:

```bash
DEMO_EMAIL=demo@tally.app DEMO_PASSWORD='DemoOnly2026' \
  pnpm --filter backend seed:demo
```

The CLI loads `backend/.env` if `DATABASE_URL` is not already exported. To
target a different database explicitly, export `DATABASE_URL` for that command
only.

### Against production (post-deploy, WP3)

Production seeding is **not** run as part of WP2; it happens after the v1.1.0
deploy. Point `DATABASE_URL` at the Neon database for one command. The seed is
INSERT-only on the journal and works with either the owner connection or the
pooled `app_runtime` connection (the append-only triggers apply equally to
both; the script never `UPDATE`/`DELETE`s `Posting` or `BusinessEvent`).

```bash
DATABASE_URL='<pooled app_runtime or owner Neon URL>' \
  pnpm --filter backend seed:demo
```

Use `--recreate` the same way for a dated refresh. Never commit connection
strings or environment files.

### Idempotency and `--recreate`

- **Re-run is a no-op.** If the demo user already owns an archived demo trip
  whose name starts with `Kandy Weekend — demo`, the script prints a report and
  changes nothing.
- **`--recreate` is an additive reset.** It seeds a *new* dated trip (for
  example `Kandy Weekend — demo (Dec 2026)`) for the demo user and leaves every
  existing trip and journal row untouched. Earlier demo trips remain on the
  account as history. If the dated name already exists, a `#2`, `#3`, … suffix
  is appended.
- **Resets never delete rows — by design.** `Posting` and `BusinessEvent` are
  append-only: database triggers reject `UPDATE`/`DELETE` for every role,
  including the owner (D1). The append-only journal is the product's core
  guarantee, so the demo reset respects it rather than fighting it. There is no
  delete-based cleanup.

## Accepted trade-offs

- **Public credentials.** The email/password (and recovery answers) are
  published in this runbook and the README. Accepted because the account is
  non-production, holds nothing sensitive, and the archived trip is read-only;
  login is still rate-limited in production.
- **Read-only demo.** Visitors cannot try write flows on the demo trip (all
  write controls are hidden and API writes return `409`). This is deliberate:
  it gives everyone the same stable, curated data and removes abuse surface.
- **Additive reset only.** Demo history accumulates on the demo account instead
  of being wiped. Old demo trips stay visible as archived history; if the demo
  email itself needs replacing, seed with a new `DEMO_EMAIL` — the old account
  and trip remain, consistent with append-only semantics.
