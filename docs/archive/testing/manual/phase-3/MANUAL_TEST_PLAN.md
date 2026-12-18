# Manual Test Plan — Tally v1.1 Phase 3

**Build under test:** branch `feat/phase3-product-surface`, Phase 3 commit
`2eb0dab` (archive/leave UI and archived read-only guard, refund and adjustment
UI, deterministic read-path ordering/indexes, trip-summary endpoint and
dashboard adoption, shared share-resolution vectors; 13 migrations, no seed
script).
**Audience:** a tester who has not read the code. Browser cases are marked
`[UI]`. Cases marked `[API]`, `[DB]`, `[DEV]` are developer checks that need a
terminal.
**Purpose:** confirm the Phase 3 product surface: role and archived read-only
UI states; archive and leave flows with confirmations and error states; refund
creation with remaining caps and server cap errors; admin balance adjustment
without a caller-supplied amount; deterministic event/ledger ordering backed by
matching indexes; the read-only trip-summary endpoint and dashboard adoption;
and shared share-resolution vectors.
**Time:** about 75–90 minutes for the core cases T1–T16; T17–T19 are optional
developer/state/accessibility checks (about 15 minutes more).
**Environment:** local development only. Use the invented accounts and data
below. Never run commands or SQL from this plan against a shared, staging or
production database.

Send back the report table in section F. A **Fail** needs the exact step,
expected vs actual, and a screenshot/curl output.

---

## A. What you need

| Tool | Version | Check |
|---|---|---|
| Git | 2.40+ | `git --version` |
| Node.js | 24 (`.nvmrc`) | `nvm use && node -v` |
| pnpm | 10 | `pnpm -v` |
| PostgreSQL 16 | local server for the dev stack | `psql --version` |
| curl + jq | any current version | `curl --version && jq --version` |
| Browser | current Chrome/Firefox/Safari | fresh profile or normal logout/login between accounts |

You need a repository checkout, terminal access for the `[SETUP]`/`[API]`/
`[DB]`/`[DEV]` checks, and browser DevTools access (Network tab, and Request
blocking for the optional error-state case).

Legend used in section E:

- `[UI]` — browser only.
- `[API]` — `curl` against the local dev API (`http://localhost:3000`).
- `[DB]` — `psql` against the local dev database (`tally_dev`).
- `[DEV]` — run a command or inspect the repository.

---

## B. Start the system

Run everything from the repository root against the local dev stack
(`http://localhost:5173` + `http://localhost:3000`).

### B1. Clean local dev database and start the dev stack [SETUP]

```bash
git switch feat/phase3-product-surface
git rev-parse --short HEAD          # expect 2eb0dab
nvm use                             # Node 24
pnpm install

# LOCAL ONLY — reset the local dev database from a clean state:
dropdb --if-exists tally_dev && createdb tally_dev

cp backend/.env.example backend/.env   # only if backend/.env does not exist yet
```

Set these values in `backend/.env` (replace `YOUR_USER` with your local OS
user):

```dotenv
DATABASE_URL=postgresql://YOUR_USER@localhost:5432/tally_dev
JWT_SECRET=local-phase3-test-secret-change-me
NODE_ENV=development
```

Then apply migrations and start both servers:

```bash
pnpm --filter backend exec prisma generate
pnpm --filter backend exec prisma migrate deploy
pnpm --filter backend exec prisma migrate status
pnpm dev
```

Expected:

- `migrate deploy` applies **13 migrations** on a clean database:
  `20260730100000_init`, `20260730110000_enforce_invariants`,
  `20260802100000_add_auth_and_roles`, `20260802172804_add_refresh_tokens`,
  `20260804000000_add_security_questions_and_password_reset`,
  `20260804120000_add_event_metadata`,
  `20261216120000_enforce_member_leave_zero_balance`,
  `20261216130000_remove_settled_trip_status`,
  `20261216140000_enforce_refund_and_posting_integrity`,
  `20261216150000_add_refresh_token_family_id`,
  `20261216160000_conditional_revoke_append_only_privileges`,
  `20261216170000_drop_balance_snapshot`, and Phase 3's
  `20261217090000_add_read_path_indexes`. There is **no seed script**; all
  accounts, trips and events are created in sections C and D.
- `migrate status` says `13 migrations found in prisma/migrations` and
  `Database schema is up to date!`.
- Backend listens on `http://localhost:3000`; Vite on `http://localhost:5173`.
- `curl -s http://localhost:3000/health` returns 200 with `status: "ok"`.
- Expected non-errors: Vite dev server does **not** send CSP headers;
  auth-specific throttling is skipped in development; Sentry is disabled
  without a DSN.
- Use Node 24 for the frontend and for the optional test commands; the default
  Node 25 installation on some machines has a pre-existing Vitest
  `localStorage` incompatibility.

---

## C. Create the test accounts

Registration only creates the account; it does not sign the user in. For each
row below:

1. Open `http://localhost:5173/register` (**Create your account**).
2. Enter **Full name**, **Email**, **Password**, **Confirm password**.
3. Under **Security questions — used to recover your account**, choose
   **Security question 1** / **Answer 1** and **Security question 2** /
   **Answer 2** (two different questions, answers at least 3 characters).
4. Click **Create account**.
5. Expected: redirected to `/login` with the banner
   `Account created — sign in to continue.`

### Account summary

| Name | Email | Password | Q1 / A1 | Q2 / A2 | Used for |
|---|---|---|---|---|---|
| Alice Owner | `tally.alice@example.com` | `TallyPass123` | In which city were you born? / `Kandy` | What was the name of your first pet? / `Fluffy` | OWNER; setup; archive/leave/adjustment/refund checks |
| Bob Member | `tally.bob@example.com` | `TallyPass123` | What was the name of your first pet? / `Rex` | What was the name of your elementary school? / `Hill School` | MEMBER; refund creation; zero-balance leave |
| Charlie Viewer | `tally.charlie@example.com` | `TallyPass123` | What was the make and model of your first car? / `Toyota Corolla` | What is the title of your favourite movie? / `Inception` | VIEWER; hidden write controls; non-member summary check |
| Dana Admin | `tally.dana@example.com` | `TallyPass123` | What is the title of your favourite movie? / `Interstellar` | In which city were you born? / `Galle` | ADMIN; member management and adjustment |

Answers are trimmed and compared case-insensitively by the backend. Email is
normalized to lowercase.

---

## D. Prepare the test data

### D1. Main Trip through the browser [UI, product behaviour]

Sign in as **Alice Owner** at `http://localhost:5173/login`:

1. On **Your Trips**, click **+ New trip**. In the **New trip** modal enter
   Trip name `Main Trip`, Description `Phase 3 role and summary baseline`,
   Currency `LKR — Sri Lankan Rupee`, click **Create trip**.
   **Expected:** toast `Trip "Main Trip" created!`; navigates to the trip
   overview.
2. Click **Add member**, enter Email address `tally.bob@example.com`, Role
   `Member — can add expenses`, click **Add member**.
   **Expected:** toast `tally.bob@example.com added to trip!`.
3. Repeat **Add member** for `tally.charlie@example.com` with Role
   `Viewer — read only`; expected toast
   `tally.charlie@example.com added to trip!`.
4. Repeat **Add member** for `tally.dana@example.com` with Role
   `Admin — can add members`; expected toast
   `tally.dana@example.com added to trip!`.
5. Click **Add expense**. In the **Add expense** modal enter Amount (LKR)
   `3000`, Description `Hotel`, Category `Stay`; under **Who paid** click
   **Alice Owner** (auto-fills the total; preview reads
   `Payer amounts cover the full total ✓`); leave **Split method** on
   **Equal** with all four people selected (preview reads
   `Rs 750 per person (4 of 4)`); click **Add expense**.
   **Expected:** toast `Expense added!`; modal closes.
6. Click **Add expense**. Enter Amount (LKR) `1000`, Description `Dinner`,
   Category `Food`; under **Who paid** click **Bob Member** (auto-fills the
   total; preview reads `Payer amounts cover the full total ✓`); leave
   **Split method** on **Equal** with all four people selected (preview reads
   `Rs 250 per person (4 of 4)`); click **Add expense**.
   **Expected:** toast `Expense added!`; modal closes.

Baseline data now exists:

| Member | Role in Main Trip | Balance after baseline expenses |
|---|---|---|
| Alice Owner | OWNER | Should receive `+ Rs 2,000` |
| Bob Member | MEMBER | Square `Rs 0` |
| Charlie Viewer | VIEWER | Owes `− Rs 1,000` |
| Dana Admin | ADMIN | Owes `− Rs 1,000` |

Check `/trips/<main-id>` (**Spent together** `Rs 4,000`; Alice **You are
owed** `Rs 2,000`), `/trips/<main-id>/balances` (**Trip Balances** →
**Member positions**), and `/trips/<main-id>/settle` (**Settle up**: Charlie
pays Alice `Rs 1,000`; Dana pays Alice `Rs 1,000`; total sum is always zero).

### D2. Shell session and lab trips [SETUP, test fixtures]

Open a terminal in the repository root and keep this same shell session for
all `[API]`/`[DB]` cases. These helpers create reusable variables and
disposable lab trips; they are test fixtures, not product behaviour. Run
against a **clean** dev database (section B1).

```bash
export API=http://localhost:3000
export DB_URL=$(grep '^DATABASE_URL=' backend/.env | cut -d= -f2-)

login_json() {
  curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$1\",\"password\":\"$2\"}"
}
get_json() { curl -s "$API$2" -H "Authorization: Bearer $1"; }
post_json() {
  curl -s -X POST "$API$2" -H "Authorization: Bearer $1" \
    -H 'Content-Type: application/json' -d "$3"
}
req() { curl -s -w '\nHTTP %{http_code}\n' "$@"; }

login_all() {
  ALICE_TOKEN=$(login_json tally.alice@example.com TallyPass123 | jq -r .accessToken)
  BOB_TOKEN=$(login_json tally.bob@example.com TallyPass123 | jq -r .accessToken)
  CHARLIE_TOKEN=$(login_json tally.charlie@example.com TallyPass123 | jq -r .accessToken)
  DANA_TOKEN=$(login_json tally.dana@example.com TallyPass123 | jq -r .accessToken)
}
login_all

MAIN_TRIP_ID=$(get_json "$ALICE_TOKEN" /trips \
  | jq -r '.[] | select(.name=="Main Trip") | .id' | head -1)

# API amounts are minor units for LKR: 100000 = Rs 1,000.

# Leave Lab: Alice OWNER; Bob, Charlie, Dana MEMBERs. Expense split only
# Alice + Dana, so Bob and Charlie are square and Dana owes Rs 500.
LEAVE_JSON=$(post_json "$ALICE_TOKEN" /trips '{"name":"Leave Lab"}')
LEAVE_TRIP_ID=$(echo "$LEAVE_JSON" | jq -r .id)
LEAVE_ALICE_MEMBER_ID=$(echo "$LEAVE_JSON" | jq -r '.members[0].id')
LEAVE_BOB_MEMBER_ID=$(post_json "$ALICE_TOKEN" "/trips/$LEAVE_TRIP_ID/members" \
  '{"email":"tally.bob@example.com","role":"MEMBER"}' | jq -r .id)
LEAVE_CHARLIE_MEMBER_ID=$(post_json "$ALICE_TOKEN" "/trips/$LEAVE_TRIP_ID/members" \
  '{"email":"tally.charlie@example.com","role":"MEMBER"}' | jq -r .id)
LEAVE_DANA_MEMBER_ID=$(post_json "$ALICE_TOKEN" "/trips/$LEAVE_TRIP_ID/members" \
  '{"email":"tally.dana@example.com","role":"MEMBER"}' | jq -r .id)
post_json "$ALICE_TOKEN" "/trips/$LEAVE_TRIP_ID/events/shared-expense" \
  "{\"amount\":100000,\"payers\":[{\"memberId\":\"$LEAVE_ALICE_MEMBER_ID\",\"amountPaid\":100000}],\"split\":{\"method\":\"EQUAL\",\"participantIds\":[\"$LEAVE_ALICE_MEMBER_ID\",\"$LEAVE_DANA_MEMBER_ID\"]},\"category\":\"Food\",\"notes\":\"Leave lab dinner\"}" >/dev/null

# Archive Lab: Alice OWNER + Bob MEMBER, one Rs 1,000 expense split equally.
ARCHIVE_JSON=$(post_json "$ALICE_TOKEN" /trips '{"name":"Archive Lab"}')
ARCHIVE_TRIP_ID=$(echo "$ARCHIVE_JSON" | jq -r .id)
ARCHIVE_ALICE_MEMBER_ID=$(echo "$ARCHIVE_JSON" | jq -r '.members[0].id')
ARCHIVE_BOB_MEMBER_ID=$(post_json "$ALICE_TOKEN" "/trips/$ARCHIVE_TRIP_ID/members" \
  '{"email":"tally.bob@example.com","role":"MEMBER"}' | jq -r .id)
ARCHIVE_EXPENSE_ID=$(post_json "$ALICE_TOKEN" "/trips/$ARCHIVE_TRIP_ID/events/shared-expense" \
  "{\"amount\":100000,\"payers\":[{\"memberId\":\"$ARCHIVE_ALICE_MEMBER_ID\",\"amountPaid\":100000}],\"split\":{\"method\":\"EQUAL\",\"participantIds\":[\"$ARCHIVE_ALICE_MEMBER_ID\",\"$ARCHIVE_BOB_MEMBER_ID\"]},\"category\":\"Food\",\"notes\":\"Archive lab dinner\"}" | jq -r .id)

# Refund Lab: Alice OWNER + Bob MEMBER, a Rs 1,000 Food expense split equally
# plus a Rs 500 loan from Alice to Bob.
REFUND_JSON=$(post_json "$ALICE_TOKEN" /trips '{"name":"Refund Lab"}')
REFUND_TRIP_ID=$(echo "$REFUND_JSON" | jq -r .id)
REFUND_ALICE_MEMBER_ID=$(echo "$REFUND_JSON" | jq -r '.members[0].id')
REFUND_BOB_MEMBER_ID=$(post_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/members" \
  '{"email":"tally.bob@example.com","role":"MEMBER"}' | jq -r .id)
REFUND_SOURCE_ID=$(post_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/events/shared-expense" \
  "{\"amount\":100000,\"payers\":[{\"memberId\":\"$REFUND_ALICE_MEMBER_ID\",\"amountPaid\":100000}],\"split\":{\"method\":\"EQUAL\",\"participantIds\":[\"$REFUND_ALICE_MEMBER_ID\",\"$REFUND_BOB_MEMBER_ID\"]},\"category\":\"Food\",\"notes\":\"Refund lab dinner\"}" | jq -r .id)
REFUND_LOAN_ID=$(post_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/events/loan" \
  "{\"lenderMemberId\":\"$REFUND_ALICE_MEMBER_ID\",\"borrowerMemberId\":\"$REFUND_BOB_MEMBER_ID\",\"amount\":50000,\"notes\":\"Fuel loan\"}" | jq -r .id)

# Adjustment Lab: Alice OWNER, Bob MEMBER, Charlie VIEWER, Dana ADMIN; no events.
ADJ_JSON=$(post_json "$ALICE_TOKEN" /trips '{"name":"Adjustment Lab"}')
ADJ_TRIP_ID=$(echo "$ADJ_JSON" | jq -r .id)
ADJ_ALICE_ID=$(echo "$ADJ_JSON" | jq -r '.members[0].id')
ADJ_BOB_ID=$(post_json "$ALICE_TOKEN" "/trips/$ADJ_TRIP_ID/members" \
  '{"email":"tally.bob@example.com","role":"MEMBER"}' | jq -r .id)
ADJ_CHARLIE_ID=$(post_json "$ALICE_TOKEN" "/trips/$ADJ_TRIP_ID/members" \
  '{"email":"tally.charlie@example.com","role":"VIEWER"}' | jq -r .id)
ADJ_DANA_ID=$(post_json "$ALICE_TOKEN" "/trips/$ADJ_TRIP_ID/members" \
  '{"email":"tally.dana@example.com","role":"ADMIN"}' | jq -r .id)

# Order Lab: Alice OWNER + Bob MEMBER, no events (tie fixture added in D3).
ORDER_JSON=$(post_json "$ALICE_TOKEN" /trips '{"name":"Order Lab"}')
ORDER_TRIP_ID=$(echo "$ORDER_JSON" | jq -r .id)
ORDER_ALICE_MEMBER_ID=$(echo "$ORDER_JSON" | jq -r '.members[0].id')
ORDER_BOB_MEMBER_ID=$(post_json "$ALICE_TOKEN" "/trips/$ORDER_TRIP_ID/members" \
  '{"email":"tally.bob@example.com","role":"MEMBER"}' | jq -r .id)

# Empty Lab: Alice OWNER only, no events, for the empty summary check.
EMPTY_JSON=$(post_json "$ALICE_TOKEN" /trips '{"name":"Empty Lab"}')
EMPTY_TRIP_ID=$(echo "$EMPTY_JSON" | jq -r .id)

echo "MAIN=$MAIN_TRIP_ID LEAVE=$LEAVE_TRIP_ID ARCHIVE=$ARCHIVE_TRIP_ID REFUND=$REFUND_TRIP_ID ADJ=$ADJ_TRIP_ID ORDER=$ORDER_TRIP_ID EMPTY=$EMPTY_TRIP_ID"
echo "REFUND_SOURCE=$REFUND_SOURCE_ID REFUND_LOAN=$REFUND_LOAN_ID ARCHIVE_EXPENSE=$ARCHIVE_EXPENSE_ID"
```

Expected: all seven trip IDs and three event IDs are non-empty (none is
`null` or blank). If `MAIN_TRIP_ID` is `null`, confirm section C accounts and
the section D1 baseline trip exist. To re-run the plan, reset the dev database
from section B1 first.

### D3. Tied-timestamp fixture for Order Lab [SETUP, test fixture]

This inserts two balanced events with the same `createdAt` into **Order Lab**
(`tie-event-b` sorts before `tie-event-a` by `id DESC`) and four postings with
the same `createdAt` (`tie-post-d` > `tie-post-c` > `tie-post-b` >
`tie-post-a`). It is **test fixture only** and runs against the local dev
database:

```bash
psql "$DB_URL" -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;

INSERT INTO "BusinessEvent" ("id", "tripId", "type", "amount", "category", "notes", "createdById", "createdAt")
SELECT 'tie-event-a', t.id, 'SHARED_EXPENSE', 1000, 'Food', 'Tie event A', u.id, TIMESTAMP '2026-01-15 12:00:00'
FROM "Trip" t
CROSS JOIN "User" u
WHERE t.name = 'Order Lab' AND u.email = 'tally.alice@example.com'
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "BusinessEvent" ("id", "tripId", "type", "amount", "category", "notes", "createdById", "createdAt")
SELECT 'tie-event-b', t.id, 'SHARED_EXPENSE', 2000, 'Food', 'Tie event B', u.id, TIMESTAMP '2026-01-15 12:00:00'
FROM "Trip" t
CROSS JOIN "User" u
WHERE t.name = 'Order Lab' AND u.email = 'tally.alice@example.com'
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Posting" ("id", "businessEventId", "memberId", "amount", "createdAt")
SELECT 'tie-post-a', 'tie-event-a', m.id, 1000, TIMESTAMP '2026-01-15 12:00:00'
FROM "Member" m
JOIN "Trip" t ON t.id = m."tripId"
JOIN "User" u ON u.id = m."userId"
WHERE t.name = 'Order Lab' AND u.email = 'tally.alice@example.com'
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Posting" ("id", "businessEventId", "memberId", "amount", "createdAt")
SELECT 'tie-post-b', 'tie-event-a', m.id, -1000, TIMESTAMP '2026-01-15 12:00:00'
FROM "Member" m
JOIN "Trip" t ON t.id = m."tripId"
JOIN "User" u ON u.id = m."userId"
WHERE t.name = 'Order Lab' AND u.email = 'tally.bob@example.com'
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Posting" ("id", "businessEventId", "memberId", "amount", "createdAt")
SELECT 'tie-post-c', 'tie-event-b', m.id, 2000, TIMESTAMP '2026-01-15 12:00:00'
FROM "Member" m
JOIN "Trip" t ON t.id = m."tripId"
JOIN "User" u ON u.id = m."userId"
WHERE t.name = 'Order Lab' AND u.email = 'tally.alice@example.com'
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Posting" ("id", "businessEventId", "memberId", "amount", "createdAt")
SELECT 'tie-post-d', 'tie-event-b', m.id, -2000, TIMESTAMP '2026-01-15 12:00:00'
FROM "Member" m
JOIN "Trip" t ON t.id = m."tripId"
JOIN "User" u ON u.id = m."userId"
WHERE t.name = 'Order Lab' AND u.email = 'tally.bob@example.com'
ON CONFLICT ("id") DO NOTHING;

COMMIT;
SQL

psql "$DB_URL" -c "SELECT \"id\", \"amount\", \"createdAt\" FROM \"BusinessEvent\" WHERE \"id\" LIKE 'tie-event-%' ORDER BY \"id\";"
psql "$DB_URL" -c "SELECT \"id\", \"businessEventId\", \"amount\", \"createdAt\" FROM \"Posting\" WHERE \"id\" LIKE 'tie-post-%' ORDER BY \"id\";"
```

Expected: 2 `BusinessEvent` rows (`tie-event-a` amount `1000`,
`tie-event-b` amount `2000`) and 4 `Posting` rows (`tie-post-a` +1000,
`tie-post-b` −1000, `tie-post-c` +2000, `tie-post-d` −2000), all with the same
`2026-01-15 12:00:00` timestamp. The `ON CONFLICT` clause keeps re-runs safe on
a database where the fixture already exists.

> **Units:** API amounts are minor units for LKR (`100` = `Rs 1`;
> `100000` = `Rs 1,000`). The UI takes major units (`3000` = `Rs 3,000`).

---

## E. Test cases

Record **Pass** or **Fail** for each case. Run T1–T16 in order unless marked
optional; T17–T19 are optional. Keep the D2 shell variables in the same
terminal. If an `[API]` call returns `HTTP 401 Unauthorized` unexpectedly
mid-run, your 15-minute access tokens expired — run `login_all` in the D2
shell and retry the call (the ID variables stay valid).

### W1 — Role gating, archive, leave, archived read-only UI

#### T1 — Role visibility matrix on active trips `[UI]`

Sign in as each account and inspect **Main Trip** (`/trips/<MAIN_TRIP_ID>`),
**Expenses**, and **Settle up**. Record the action buttons visible in each
header.

| Account | Overview header buttons (exact labels) | Expenses header buttons | Settle up suggestion cards |
|---|---|---|---|
| Alice Owner (OWNER) | Add member, Loan, Record payment, Adjust balances, Archive trip, Add expense — **no Leave trip** | Loan, Record payment, Adjust balances, Add expense | Record payment visible |
| Dana Admin (ADMIN) | Add member, Loan, Record payment, Adjust balances, Leave trip, Add expense — **no Archive trip** | Loan, Record payment, Adjust balances, Add expense | Record payment visible |
| Bob Member (MEMBER) | Loan, Record payment, Leave trip, Add expense — no Add member, no Adjust balances, no Archive trip | Loan, Record payment, Add expense — no Adjust balances | Record payment visible |
| Charlie Viewer (VIEWER) | Leave trip only — no Add member, no Loan, no Record payment, no Adjust balances, no Archive trip, no Add expense | No action buttons | No Record payment button on either suggestion |

Also check the empty state and archived-independent role gating in
**Adjustment Lab** (no events yet):

| Step | Expected |
|---|---|
| Sign in as Bob Member and open Adjustment Lab → **Expenses** | **No expenses yet** empty state includes the **Add expense** button |
| Sign in as Charlie Viewer and open Adjustment Lab → **Expenses** | **No expenses yet** empty state has **no** **Add expense** button; no header action buttons |

**Expected:** the role matrix above matches exactly on active trips. Client
gating is a convenience; backend guards remain authoritative (checked in
T3/T5/T11).

#### T2 — Leave trip: zero-balance success `[UI]`

Bob Member is square in **Leave Lab** (`Rs 0`).

| Step | Expected |
|---|---|
| Sign in as Bob and open **Leave Lab** (`/trips/<LEAVE_TRIP_ID>`) | Overview shows **You are** `square`; header includes **Leave trip** |
| Click **Leave trip**; in the **Leave trip** dialog click **Cancel** | Dialog closes; Bob is still a member; no API request to leave |
| Click **Leave trip** again and read the dialog | Title **Leave trip**; copy: `You will stop being a member of Leave Lab and it will disappear from your trips list. You can only rejoin if a trip admin adds you again.` No balance warning; **Cancel** and **Leave** buttons; **Leave** is enabled |
| Click **Leave** | Success toast `You left the trip.`; dialog closes; navigates to `/trips`; **Leave Lab** no longer appears in Bob's trips list |
| Sign in as Alice Owner and open **Leave Lab** | Bob is gone from the trip; overview subline says `3 travelers`; balances and ledger still balance to zero |
| As Bob, open `http://localhost:5173/trips/<LEAVE_TRIP_ID>` directly | Error card `We could not load this trip.` with **Retry** (the backend returns 404 to a former member) |

#### T3 — Leave trip: non-zero guidance, owner guard, server 400 `[UI]` + `[API]`

Continue in **Leave Lab** after Bob left. Data: Alice Owner, Charlie Member
and Dana Member remain; Dana owes `− Rs 500`, Charlie is square.

| Step | Action | Expected |
|---|---|---|
| 1 | `[UI]` Sign in as Dana and open **Leave Lab** → **Leave trip** | Dialog shows warning `Your balance must be settled first. Settle up so your balance is zero (currently − Rs 500), then try leaving again.`; **Leave** button is disabled |
| 2 | `[API]` `req -X POST "$API/trips/$LEAVE_TRIP_ID/members/leave" -H "Authorization: Bearer $DANA_TOKEN"` | HTTP **400** with message `Cannot leave this trip with a non-zero balance. Settle your balance first.`; Dana is still an active member |
| 3 | `[UI]` Sign in as Alice Owner and open **Leave Lab** | **No Leave trip** button (OWNER cannot leave); **Archive trip** is shown |
| 4 | `[API]` `req -X POST "$API/trips/$LEAVE_TRIP_ID/members/leave" -H "Authorization: Bearer $ALICE_TOKEN"` | HTTP **400** with message `The trip OWNER cannot leave. Transfer ownership or archive the trip first.` |
| 5 | `[UI]` Sign in as Charlie and open **Leave Lab** → **Leave trip**; then click **Cancel** | Dialog opens with no warning (Charlie is square) and **Leave** is enabled; Cancel closes without leaving |
| 6 | `[API]` Make Charlie non-zero while Charlie stays in the trip:<br>`post_json "$ALICE_TOKEN" "/trips/$LEAVE_TRIP_ID/events/shared-expense" "{\"amount\":10000,\"payers\":[{\"memberId\":\"$LEAVE_ALICE_MEMBER_ID\",\"amountPaid\":10000}],\"split\":{\"method\":\"EQUAL\",\"participantIds\":[\"$LEAVE_ALICE_MEMBER_ID\",\"$LEAVE_CHARLIE_MEMBER_ID\"]},\"category\":\"Food\",\"notes\":\"Stale leave expense\"}" \| jq '{id,type,amount}'` | HTTP 201-shaped JSON with a new `SHARED_EXPENSE` id, type `SHARED_EXPENSE`, amount `10000` (Charlie now owes `− Rs 50`) |
| 7 | `[UI]` Reload Charlie's **Leave Lab** overview and reopen **Leave trip** | Overview shows **You owe** `Rs 50`; dialog warning shows `(currently − Rs 50)` and **Leave** is disabled |
| 8 | `[API]` `req -X POST "$API/trips/$LEAVE_TRIP_ID/members/leave" -H "Authorization: Bearer $CHARLIE_TOKEN"` | HTTP **400** with message `Cannot leave this trip with a non-zero balance. Settle your balance first.`; Charlie remains an active member |

*(The inline dialog display of a stale-data 400 is covered by the automated
LeaveTripModal component test; the server message and client guidance are
verified above.)*

#### T4 — Archive trip confirmation and read-only UI `[UI]`

Sign in as **Alice Owner** and open **Archive Lab** (`/trips/<ARCHIVE_TRIP_ID>`).
It has one Rs 1,000 Food expense split equally between Alice and Bob.

| Step | Expected |
|---|---|
| Click **Archive trip** | Modal title **Archive trip**; copy explains read-only view access and ends `This cannot be undone — an archived trip cannot be unarchived.`; buttons **Cancel** and **Archive** |
| Click **Cancel** | Modal closes; no `POST .../archive` request; trip stays active (no banner; header buttons still present) |
| Click **Archive trip**, then click **Archive** | Request `POST /api/trips/<ARCHIVE_TRIP_ID>/archive` returns 200; button shows pending/disabled state; toast `Archive Lab is archived and now read-only.`; modal closes |
| Inspect **Archive Lab** overview | Archived banner appears with title `This trip is archived and read-only` and text `You can still view expenses, balances, settle up, and the ledger. No new expenses, payments, or changes can be added.`; **all header action buttons are gone** (no Add member, Loan, Record payment, Adjust balances, Archive trip, Leave trip, Add expense); **Spent together** still `Rs 1,000`, latest row still shows `Archive lab dinner`, chart still renders |
| Open **Expenses** | Banner visible; no header action buttons; **All Expenses** shows `Archive lab dinner` `Rs 1,000` |
| Open **Expenses → Archive lab dinner** details | **Shared expense details** opens; the **Refunds** section shows refunded/still-refundable amounts but **no Refund button** |
| Open **Balances** | Banner visible; **Trip Balances** and **Member positions** render (Alice `+ Rs 500`, Bob `− Rs 500`) |
| Open **Settle up** | Banner visible; suggestion `Bob Member pays Alice Owner` `Rs 500` is listed, but **no Record payment button** |
| Open **Ledger** (Alice and Bob chips) | Banner visible; entries and member switching still work |
| Sign in as **Bob Member** and open Archive Lab overview and Expenses | Same read-only banner; no write controls, no **Leave trip** |
| Open **Your Trips** (`/trips`) as Alice | **Archived** section lists **Archive Lab** with badge **Archived**; active trips remain under **Active trips** |

#### T5 — Archived trip API authority and reads `[API]` + `[UI]`

Continue with **Archive Lab** archived. Run in the D2 shell:

```bash
# Non-owner cannot archive (role guard runs first)
req -X POST "$API/trips/$ARCHIVE_TRIP_ID/archive" \
  -H "Authorization: Bearer $BOB_TOKEN"

# Archived trip rejects writes with the shared 409 message
req -X POST "$API/trips/$ARCHIVE_TRIP_ID/events/shared-expense" \
  -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"amount\":10000,\"payers\":[{\"memberId\":\"$ARCHIVE_ALICE_MEMBER_ID\",\"amountPaid\":10000}],\"split\":{\"method\":\"EQUAL\",\"participantIds\":[\"$ARCHIVE_ALICE_MEMBER_ID\",\"$ARCHIVE_BOB_MEMBER_ID\"]}}"
req -X POST "$API/trips/$ARCHIVE_TRIP_ID/events/refund" \
  -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"refundOfId\":\"$ARCHIVE_EXPENSE_ID\",\"refundAmount\":10000}"

# Nothing was written; reads still work
get_json "$ALICE_TOKEN" "/trips/$ARCHIVE_TRIP_ID/events" | jq '{total, types: [.items[].type]}'

for path in \
  "/trips/$ARCHIVE_TRIP_ID" \
  "/trips/$ARCHIVE_TRIP_ID/events" \
  "/trips/$ARCHIVE_TRIP_ID/ledger/balances" \
  "/trips/$ARCHIVE_TRIP_ID/ledger" \
  "/trips/$ARCHIVE_TRIP_ID/settlements/suggestions"; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$API$path" -H "Authorization: Bearer $ALICE_TOKEN")
  echo "$code $path"
done
```

**Expected:**

- Bob archive: HTTP **403**, message
  `Insufficient permissions. Required: OWNER, your role: MEMBER`.
- Shared-expense and refund writes: both HTTP **409**, message
  `Trip is archived and read-only`.
- Events JSON: `total: 1`, `types: ["SHARED_EXPENSE"]`.
- Every read route prints `200 <path>`.
- Archive summary readability is checked in T13.

---

### W2 — Refund creation UI

#### T6 — Refund modal validation and partial refund `[UI]`

Sign in as **Bob Member** and open **Refund Lab**. It contains a Rs 1,000
Food expense `Refund lab dinner` (Alice paid, split Alice/Bob) and a Rs 500
`Fuel loan` (Alice lent Bob).

| Step | Expected |
|---|---|
| Open Refund Lab overview | **Spent together** `Rs 1,000`; **Where the money went** shows **Food** `Rs 1,000` (the Rs 500 loan is excluded from spending); **Latest** lists `Fuel loan` then `Refund lab dinner` |
| Open **Expenses** → click `Refund lab dinner` | Title **Shared expense details**; **Refunds** section shows `Refunded so far` `Rs 0`, `Still refundable` `Rs 1,000`, and a **Refund** button |
| Click **Refund** | Modal title **Record a refund**; summary shows `Original shared expense` / `Refund lab dinner`, `Original amount` `Rs 1,000`, `Already refunded` `Rs 0`, `Still refundable` `Rs 1,000`; copy `Record how much of the original shared expense was returned. You can refund up to Rs 1,000.`; fields **Amount (LKR)** placeholder `0.00`, **Notes** `(optional)` placeholder `e.g. Hotel overcharge`, **Category** `(optional)` default `Same as the original`; **Record refund** is disabled |
| Enter `0` in Amount | Inline alert `Enter an amount greater than zero.`; **Record refund** remains disabled |
| Enter `1500` in Amount | Inline alert `You can refund at most Rs 1,000.`; **Record refund** remains disabled |
| Enter `400` in Amount and Notes `Partial refund`; leave Category on `Same as the original` | Error clears; **Record refund** becomes enabled |
| Click **Record refund** | Request `POST /api/trips/<REFUND_TRIP_ID>/events/refund` returns 201; toast `Refund recorded!`; modal closes; Expenses shows a `Refund` row `Partial refund` `Rs 400` recorded by Bob Member |
| Open `Refund lab dinner` details again | `Refunded so far` `Rs 400`; `Still refundable` `Rs 600`; **Refund** button still present |
| Open Refund Lab overview | **Spent together** `Rs 600`; **Where the money went** shows **Food** `Rs 600` |

#### T7 — Stale refund cap error and fully refunded state `[UI]` + `[API]`

Continue as Bob in **Refund Lab** (the source has `40000` refunded,
remaining `60000`).

1. Open `Refund lab dinner` details → click **Refund**.
2. In the modal, enter Amount `500` (valid against the cached remaining
   `Rs 600`) and leave the modal open.
3. In the D2 shell, create a second partial refund as Alice:

```bash
SECOND_REFUND=$(post_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/events/refund" \
  "{\"refundOfId\":\"$REFUND_SOURCE_ID\",\"refundAmount\":30000,\"notes\":\"Second partial\"}")
echo "$SECOND_REFUND" | jq '{id, type, amount, refundOfId}'
```

**Expected:** non-null `id`, `type: "REFUND"`, `amount: 30000`, `refundOfId`
equals `$REFUND_SOURCE_ID` (HTTP 201 under the hood).

| Step | Expected |
|---|---|
| In Bob's open modal (still showing `Still refundable Rs 600`), click **Record refund** | Server rejects with HTTP **400**; inline alert shows `Cumulative refunds cannot exceed the original event amount (100000)`; modal stays open; no success toast; no new refund row |
| Click **Cancel**, reload the page, and reopen **Refund lab dinner** details | `Refunded so far` `Rs 700`; `Still refundable` `Rs 300` |
| Click **Refund**, enter Amount `300`, Notes `Final refund`, click **Record refund** | Toast `Refund recorded!`; modal closes |
| Open `Refund lab dinner` details again | `Refunded so far` `Rs 1,000`; no `Still refundable` row; note `Fully refunded — no amount remains to refund.`; **no Refund button** |
| Open Refund Lab overview | **Spent together** `Rs 0`; **Where the money went** shows `No shared spending yet. Add an expense and the breakdown will appear here.` |

#### T8 — Loan refund and spending exclusion `[UI]`

Continue as **Bob Member** in **Refund Lab**.

| Step | Expected |
|---|---|
| Reload and open **Expenses** → click `Fuel loan` | Title **Loan details**; **Refunds** section shows `Refunded so far` `Rs 0`, `Still refundable` `Rs 500`, **Refund** button |
| Click **Refund** | Modal summary shows `Original loan` / `Fuel loan`, `Original amount` `Rs 500`, `Already refunded` `Rs 0`, `Still refundable` `Rs 500`; copy reads `Record how much of the original loan was returned. You can refund up to Rs 500.` |
| Enter Amount `200`, Notes `Loan refund`, click **Record refund** | Toast `Refund recorded!`; modal closes; Expenses shows `Loan refund` `Rs 200` |
| Open `Fuel loan` details again | `Refunded so far` `Rs 200`; `Still refundable` `Rs 300` |
| Open Refund Lab overview | **Spent together** remains `Rs 0` with `No shared spending yet. Add an expense and the breakdown will appear here.` — loans and refunds of loans are excluded from spending |

#### T9 — Refund eligibility and role/status gating `[UI]`

Use **Main Trip** (`Hotel` is a Rs 3,000 shared expense), **Refund Lab**
(has refund rows), and archived **Archive Lab**.

| Step | Expected |
|---|---|
| As **Bob Member**, open Main Trip → Expenses → click `Hotel` | **Shared expense details** shows `Refunded so far Rs 0`, `Still refundable Rs 3,000`, and **Refund** button |
| As **Alice Owner**, open Main Trip → `Hotel` details | **Refund** button visible |
| As **Dana Admin**, open Main Trip → `Hotel` details | **Refund** button visible |
| As **Charlie Viewer**, open Main Trip → `Hotel` details | **Refunds** section shows `Refunded so far Rs 0`, `Still refundable Rs 3,000`, but **no Refund button** |
| As Bob, open Refund Lab → Expenses → click `Partial refund` (a REFUND event) | Title **Refund details**; **no Refunds section** and **no Refund button** |
| As Alice, open archived Archive Lab → `Archive lab dinner` details | **Refunds** section shows amounts but **no Refund button** (archived trips are read-only) |

---

### W3 — Adjustment creation UI

#### T10 — Adjustment modal validation and creation `[UI]`

Sign in as **Dana Admin** (ADMIN in **Adjustment Lab**, which has no events
yet) and open `/trips/<ADJ_TRIP_ID>`.

| Step | Expected |
|---|---|
| Inspect Overview header | Add member, Loan, Record payment, Adjust balances, Leave trip, Add expense — **no Archive trip** |
| Click **Adjust balances** | Modal title **Adjust balances**; copy: `Enter positive amounts for members who should receive more, and negative amounts for members who owe more. The amounts must add up to zero.` Fields exist for all active members: Alice Owner, Bob Member, Charlie Viewer, Dana Admin; each Amount input placeholder `0.00`; status reads `Signed total: Rs 0 · No amounts entered`; **Adjust balances** button is disabled |
| Enter `0` for Alice and `0` for Bob | Status still `Signed total: Rs 0 · No amounts entered`; button stays disabled; no Adjustment amount preview |
| Clear those and enter Alice `600`, Bob `300` | Status `Signed total: + Rs 900 · Not balanced yet`; preview shows `Adjustment amount` `Rs 900` with `Calculated from the positive entries only.`; button stays disabled |
| Enter Charlie `-900` | Status `Signed total: Rs 0 · Balanced ✓`; preview remains `Rs 900`; button becomes enabled |
| Enter Description `Missed payment fix` and click **Adjust balances** | Network `POST /api/trips/<ADJ_TRIP_ID>/events/adjustment` returns 201; request JSON contains `postings` with Alice `60000`, Bob `30000`, Charlie `-90000` and `notes`, and **no `amount` key**; toast `Balances adjusted!`; modal closes |
| View **Expenses** | Row title `Missed payment fix`; meta includes `Adjustment`, `recorded by Dana Admin`; amount `Rs 900` |
| Click the `Missed payment fix` row | Title **Adjustment details**; section **Applies a balance adjustment of** lists Alice `+ Rs 600`, Bob `+ Rs 300`, Charlie `− Rs 900`; **no Refunds section** and no Refund button |
| Open **Balances** | **Member positions**: Alice Should receive `+ Rs 600`, Bob Should receive `+ Rs 300`, Dana Settled up `Rs 0`, Charlie Owes `− Rs 900`; chart balanced |
| Open Overview | **Spent together** `Rs 0`; **Where the money went** shows `No shared spending yet. Add an expense and the breakdown will appear here.`; **Latest** shows `Missed payment fix` `Adjustment · Today · recorded by Dana Admin` `Rs 900` |
| Active-member filter check: sign in as Alice Owner, open **Leave Lab** → **Adjust balances** | Modal lists Alice Owner, Charlie Member, Dana Member only — **Bob Member (who left in T2) is not listed**; click **Cancel** |

#### T11 — Adjustment role gating and server guards `[UI]` + `[API]`

Use **Adjustment Lab** (one adjustment created in T10).

| Step | Action | Expected |
|---|---|---|
| 1 | `[UI]` Sign in as Bob Member and open Adjustment Lab overview and Expenses | Overview shows no Add member, no Adjust balances, no Archive trip; Expenses header has Loan, Record payment, Add expense only — **no Adjust balances** |
| 2 | `[UI]` Sign in as Charlie Viewer and open Adjustment Lab overview and Expenses | Overview shows only Leave trip; Expenses has no action buttons |
| 3 | `[API]` Bob (MEMBER) posts a balanced adjustment:<br>`req -X POST "$API/trips/$ADJ_TRIP_ID/events/adjustment" -H "Authorization: Bearer $BOB_TOKEN" -H 'Content-Type: application/json' -d "{\"postings\":[{\"memberId\":\"$ADJ_ALICE_ID\",\"amount\":10000},{\"memberId\":\"$ADJ_BOB_ID\",\"amount\":-10000}]}"` | HTTP **403**, message `Insufficient permissions. Required: ADMIN, your role: MEMBER` |
| 4 | `[API]` Dana (ADMIN) posts an unbalanced adjustment:<br>`req -X POST "$API/trips/$ADJ_TRIP_ID/events/adjustment" -H "Authorization: Bearer $DANA_TOKEN" -H 'Content-Type: application/json' -d "{\"postings\":[{\"memberId\":\"$ADJ_ALICE_ID\",\"amount\":150000},{\"memberId\":\"$ADJ_BOB_ID\",\"amount\":-100000}]}"` | HTTP **422**, message `Postings do not balance: sum is 50000 (expected 0)` |
| 5 | `[API]` Dana posts a caller-supplied `amount`:<br>`req -X POST "$API/trips/$ADJ_TRIP_ID/events/adjustment" -H "Authorization: Bearer $DANA_TOKEN" -H 'Content-Type: application/json' -d "{\"amount\":90000,\"postings\":[{\"memberId\":\"$ADJ_ALICE_ID\",\"amount\":60000},{\"memberId\":\"$ADJ_BOB_ID\",\"amount\":-60000}]}"` | HTTP **400** validation error whose message mentions `amount` (for example `property amount should not exist`) |
| 6 | `[API]` `get_json "$ALICE_TOKEN" "/trips/$ADJ_TRIP_ID/events" \| jq .total` | `1` (only T10's adjustment; none of the rejected requests created an event) |

---

### W5 — Trip summary and dashboard adoption

#### T12 — Dashboard summary adoption and single-request load `[UI]`

Sign in as **Alice Owner**, open DevTools → **Network**, clear the log, and
navigate to **Main Trip** (`/trips/<MAIN_TRIP_ID>`).

| Step | Expected |
|---|---|
| Inspect the Network requests for the page | `GET /api/trips/<MAIN_TRIP_ID>/summary` returns 200 once; `GET /api/trips/<MAIN_TRIP_ID>` and `GET /api/trips/<MAIN_TRIP_ID>/ledger/balances` also return 200; there are **no** `GET /api/trips/<MAIN_TRIP_ID>/events?page=...` requests from the overview |
| Inspect the overview | **Spent together** `Rs 4,000`; Alice **You are owed** `Rs 2,000`; **Where the money went** lists **Stay** `Rs 3,000` then **Food** `Rs 1,000` (largest first); **Latest** lists `Dinner` (meta `Food · <date> · paid by Bob Member`, `Rs 1,000`) then `Hotel` (meta `Stay · <date> · paid by Alice Owner`, `Rs 3,000`) — newest first, capped at five |
| Click the `Dinner` row in **Latest** | **Shared expense details** opens from the summary payload with **no additional `/api/trips/<MAIN_TRIP_ID>/events` request**; total `Rs 1,000`; **Paid by** Bob Member; **Who owes what** shows each person's share/owed state |
| Confirm mutation refresh (already observed in T6–T10) | Refund/adjustment changes updated the dashboard totals and latest rows after their mutations without a manual reload or page fan-out |

#### T13 — Summary endpoint contract, auth, empty and archived trips `[API]`

Run in the D2 shell against **Empty Lab**, **Main Trip**, **Refund Lab**,
**Leave Lab**, and archived **Archive Lab**.

```bash
# Empty summary
get_json "$ALICE_TOKEN" "/trips/$EMPTY_TRIP_ID/summary" \
  | jq -e 'keys == ["categories","recentEvents","totalSpent","tripId"] and .totalSpent == 0 and (.categories|length) == 0 and (.recentEvents|length) == 0'

# Populated summary (Main Trip)
get_json "$ALICE_TOKEN" "/trips/$MAIN_TRIP_ID/summary" \
  | jq '{tripId, keys:(keys|sort), totalSpent, categories, recent:[.recentEvents[] | {type, notes, amount, refundedTotal, hasPostings:(.postings|length > 0), createdBy:.createdBy.email, hasMetadata:(.metadata != null)}]}'

# Viewer (VIEWER+) can read the summary
get_json "$CHARLIE_TOKEN" "/trips/$MAIN_TRIP_ID/summary" | jq .totalSpent

# Unauthenticated
req "$API/trips/$MAIN_TRIP_ID/summary"

# Non-member (Charlie is not in Refund Lab)
req "$API/trips/$REFUND_TRIP_ID/summary" -H "Authorization: Bearer $CHARLIE_TOKEN"

# Left member (Bob left Leave Lab in T2)
req "$API/trips/$LEAVE_TRIP_ID/summary" -H "Authorization: Bearer $BOB_TOKEN"

# Unknown trip
req "$API/trips/unknown-trip-id/summary" -H "Authorization: Bearer $ALICE_TOKEN"

# Archived trip is still readable
get_json "$ALICE_TOKEN" "/trips/$ARCHIVE_TRIP_ID/summary" \
  | jq '{totalSpent, categories, recentCount:(.recentEvents|length)}'
```

**Expected:**

- Empty check prints `true` (exactly `tripId`, `totalSpent: 0`,
  `categories: []`, `recentEvents: []`).
- Main summary: `keys` sorted
  `["categories","recentEvents","totalSpent","tripId"]`; `totalSpent:
  400000`; `categories`:
  `[{"category":"Stay","amount":300000},{"category":"Food","amount":100000}]`;
  `recent` newest first: `Dinner` (`amount: 100000`, `refundedTotal: 0`,
  `hasPostings: true`, `createdBy: "tally.alice@example.com"`,
  `hasMetadata: true`) then `Hotel` (`amount: 300000`, `refundedTotal: 0`,
  same flags).
- Viewer read prints `400000`.
- Unauthenticated returns HTTP **401** (`Unauthorized`).
- Non-member, left member and unknown trip each return HTTP **403** with
  message `You are not a member of this trip`.
- Archived summary returns HTTP 200 with `totalSpent: 100000`, `categories:
  [{"category":"Food","amount":100000}]`, `recentCount: 1`.

#### T14 — `refundedTotal`, summary refund/loan rules, and no writes `[API]` + `[DB]`

**Refund Lab** now has 6 events: the Rs 1,000 Food expense (fully refunded
400 + 300 + 300), the Rs 500 loan (refunded 200), and four refunds.

```bash
# Event list: total 6; original refundedTotal 100000; refund events 0
get_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/events?pageSize=50" \
  | jq --arg src "$REFUND_SOURCE_ID" '{total, original:[.items[] | select(.id == $src) | {type, amount, refundedTotal}], refundTotals:([.items[] | select(.type == "REFUND") | .refundedTotal] | unique)}'

# Detail: original refundedTotal 100000
get_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/events/$REFUND_SOURCE_ID" \
  | jq '{id, type, amount, refundedTotal}'

# Summary: spending excludes loans/loan refunds; fully refunded Food is dropped;
# recentEvents is the newest 5 full payloads
get_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/summary" \
  | jq '{totalSpent, categories, recentCount:(.recentEvents|length), recent:[.recentEvents[] | {type, notes, amount, refundedTotal}]}'

# Read-only check: table counts before/after a summary request must match
psql "$DB_URL" -Atc 'SELECT (SELECT count(*) FROM "BusinessEvent"), (SELECT count(*) FROM "Posting"), (SELECT count(*) FROM "Member"), (SELECT count(*) FROM "Trip");' > /tmp/tally-p3-before
get_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/summary" > /dev/null
psql "$DB_URL" -Atc 'SELECT (SELECT count(*) FROM "BusinessEvent"), (SELECT count(*) FROM "Posting"), (SELECT count(*) FROM "Member"), (SELECT count(*) FROM "Trip");' > /tmp/tally-p3-after
diff -u /tmp/tally-p3-before /tmp/tally-p3-after && echo "no writes"
```

**Expected:**

- Event list: `total: 6`; `original: [{"type":"SHARED_EXPENSE","amount":100000,"refundedTotal":100000}]`;
  `refundTotals: [0]`.
- Detail: `type: "SHARED_EXPENSE"`, `amount: 100000`, `refundedTotal: 100000`.
- Summary: `totalSpent: 0`, `categories: []`, `recentCount: 5`, and `recent`
  in newest-first order:
  1. `REFUND` `Loan refund` `amount: 20000` `refundedTotal: 0`
  2. `REFUND` `Final refund` `amount: 30000` `refundedTotal: 0`
  3. `REFUND` `Second partial` `amount: 30000` `refundedTotal: 0`
  4. `REFUND` `Partial refund` `amount: 40000` `refundedTotal: 0`
  5. `LOAN` `Fuel loan` `amount: 50000` `refundedTotal: 20000`
- Counts `before` and `after` are identical; `diff` prints nothing and the
  command prints `no writes`.

---

### W4 — Indexes and deterministic ordering

#### T15 — Read-path migration and indexes `[DB]` + `[DEV]`

```bash
pnpm --filter backend exec prisma migrate status

psql "$DB_URL" -c "
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE tablename IN ('BusinessEvent', 'Posting')
ORDER BY tablename, indexname;"

grep -RInE "useAllEvents|fetchAllEvents" frontend/src || echo "no page fan-out references"
test ! -e frontend/src/lib/tripSummary.ts && echo "client tripSummary.ts removed"
```

**Expected:**

- `prisma migrate status`: `13 migrations found in prisma/migrations` and
  `Database schema is up to date!` (includes
  `20261217090000_add_read_path_indexes`).
- `pg_indexes` returns exactly these six rows for these tables (plus their
  definitions):
  - `BusinessEvent_pkey`
  - `BusinessEvent_tripId_createdAt_id_idx` —
    `USING btree ("tripId", "createdAt" DESC, id DESC)`
  - `BusinessEvent_tripId_type_idx` — `USING btree ("tripId", type)`
  - `Posting_businessEventId_idx` — `USING btree ("businessEventId")`
  - `Posting_memberId_createdAt_id_idx` —
    `USING btree ("memberId", "createdAt" DESC, id DESC)`
  - `Posting_pkey`
- **No** `Posting_memberId_idx` row remains (the redundant single-column index
  was dropped).
- Grep prints `no page fan-out references`; the file check prints
  `client tripSummary.ts removed`.

#### T16 — Deterministic ordering with tied timestamps `[API]` + `[UI]`

Use **Order Lab** with the D3 fixture (two events and four postings all
sharing `createdAt = 2026-01-15 12:00:00`).

```bash
# Full event list: id DESC breaks the createdAt tie -> B then A
get_json "$ALICE_TOKEN" "/trips/$ORDER_TRIP_ID/events?pageSize=50" | jq '[.items[].id]'

# Event pagination across equal timestamps: no duplicates, no omissions
get_json "$ALICE_TOKEN" "/trips/$ORDER_TRIP_ID/events?page=1&pageSize=1" | jq '{ids:[.items[].id], total, totalPages}'
get_json "$ALICE_TOKEN" "/trips/$ORDER_TRIP_ID/events?page=2&pageSize=1" | jq '{ids:[.items[].id], total, totalPages}'

# Alice member ledger: posting id DESC -> tie-post-c then tie-post-a
get_json "$ALICE_TOKEN" "/trips/$ORDER_TRIP_ID/ledger/members/$ORDER_ALICE_MEMBER_ID?pageSize=50" | jq '[.items[].postingId]'
get_json "$ALICE_TOKEN" "/trips/$ORDER_TRIP_ID/ledger/members/$ORDER_ALICE_MEMBER_ID?page=1&pageSize=1" | jq '{ids:[.items[].postingId], total, totalPages}'
get_json "$ALICE_TOKEN" "/trips/$ORDER_TRIP_ID/ledger/members/$ORDER_ALICE_MEMBER_ID?page=2&pageSize=1" | jq '{ids:[.items[].postingId], total, totalPages}'

# Trip ledger: all four postings share createdAt -> id DESC
get_json "$ALICE_TOKEN" "/trips/$ORDER_TRIP_ID/ledger?pageSize=50" | jq '[.items[].id]'
for p in 1 2 3 4; do
  get_json "$ALICE_TOKEN" "/trips/$ORDER_TRIP_ID/ledger?page=$p&pageSize=1" | jq -r '.items[0].id'
done

# Summary recent events use the same tie-breaker
get_json "$ALICE_TOKEN" "/trips/$ORDER_TRIP_ID/summary" \
  | jq '{totalSpent, categories, recent:[.recentEvents[].id]}'
```

**Expected:**

- Event list: `["tie-event-b","tie-event-a"]`. Pagination page 1
  `{"ids":["tie-event-b"],"total":2,"totalPages":2}`; page 2
  `{"ids":["tie-event-a"],"total":2,"totalPages":2}`.
- Alice member ledger: `["tie-post-c","tie-post-a"]`; paginated page 1
  `["tie-post-c"]`, page 2 `["tie-post-a"]` (`total: 2`, `totalPages: 2`).
- Trip ledger: `["tie-post-d","tie-post-c","tie-post-b","tie-post-a"]`; the
  pageSize=1 loop prints those same four IDs in order, one per page, with no
  duplicates.
- Summary: `totalSpent: 3000`, `categories:
  [{"category":"Food","amount":3000}]`, `recent:
  ["tie-event-b","tie-event-a"]`.

`[UI]` Sign in as Alice and open **Order Lab**:

| Screen | Expected order |
|---|---|
| Overview → **Latest** | `Tie event B` then `Tie event A` |
| Expenses | `Tie event B` then `Tie event A` |
| Ledger (Alice default member) | `Tie event B` then `Tie event A` |

---

### W6 — Shared share-resolution vectors (optional developer check)

#### T17 — Shared vectors consumed by backend and frontend suites `[DEV]`

Run with Node 24 (`nvm use`):

```bash
jq '.cases | length' docs/testing/vectors/share-resolution.json
grep -n "share-resolution.json" backend/tests/posting-engine.spec.ts frontend/src/lib/shareResolution.vectors.test.ts

pnpm --filter backend exec jest --config ./test/jest-posting-engine.json tests/posting-engine.spec.ts --runInBand
pnpm --filter frontend exec vitest run src/lib/shareResolution.vectors.test.ts
```

**Expected:**

- Fixture reports `10` valid cases across `EQUAL`, `PERCENTAGE`, `EXACT`,
  `CUSTOM`, and `SHARES`.
- Both test files reference the shared path
  `docs/testing/vectors/share-resolution.json` (no duplicated expected maps in
  source tests).
- Backend Jest passes the file, including the vector-driven cases named
  `equal-exact-division`, `percentage-remainder-tie-by-member-id`,
  `shares-remainder-tie-by-member-id`, and `shares-largest-remainder-wins`.
- Frontend Vitest reports `1` file and `10` tests passed, including
  `percentage-remainder-tie-by-member-id` and
  `shares-remainder-tie-by-member-id`.

---

### Optional state / accessibility checks

#### T18 — Summary error and retry states `[UI]` (optional)

As **Alice Owner** on **Main Trip**:

1. Open DevTools → **Network** → **Request blocking** and add pattern
   `*/api/trips/*/summary*`.
2. Reload `/trips/<MAIN_TRIP_ID>`.
   **Expected:** the trip loads; **Where the money went** shows
   `We could not load spending.` with a **Retry** button; **Latest** shows
   `We could not load recent activity.` with a **Retry** button; the trip
   heading and balance chart still render.
3. Remove the blocking pattern and click **Retry** in either card.
   **Expected:** both cards recover with the T12 values (**Spent together**
   `Rs 4,000`, Stay `Rs 3,000`, Food `Rs 1,000`, Latest Dinner then Hotel).

#### T19 — New modal keyboard and 390 px check `[UI]` (optional)

1. As **Alice Owner** on **Main Trip**, open **Archive trip** (do **not**
   confirm), then press `Tab` repeatedly and `Escape`.
   **Expected:** focus stays inside the dialog while tabbing; `Escape` closes
   the dialog and focus returns to the **Archive trip** button; no archive
   request is sent.
2. Open Main Trip → `Hotel` details → **Refund**; resize the viewport to about
   390 px wide and try the modal. Repeat with **Adjust balances** as Dana
   Admin on Adjustment Lab.
   **Expected:** dialogs fit/scroll without horizontal page overflow; amount
   inputs, notes and Cancel/confirm buttons remain usable.

---

### Coverage map

| Phase 3 item | Cases |
|---|---|
| W1 permissions helper, archive/leave UI, archived read-only guard | T1–T5 |
| W2 refund creation UI and additive `refundedTotal` | T6–T9, T14 |
| W3 adjustment creation UI and role/zero-sum/amount guards | T10–T11 |
| W4 indexes migration and deterministic `createdAt DESC, id DESC` ordering | T15–T16 |
| W5 summary endpoint contract and dashboard adoption | T12–T14 |
| W6 shared share-resolution vectors | T17 (optional developer check) |
| Empty/error/confirmation states, modal accessibility/responsive | T4, T7, T10, T18–T19 |

Phase 3 plan §4 manual smoke bullets map as follows: archived read-only and
no write buttons in T4–T5; refund remaining and over-cap server error in
T6–T8; balanced/unbalanced adjustment and role gating in T10–T11; zero/non-zero
leave in T2–T3; dashboard summary with one request instead of fan-out in T12.

---

## F. Report format

Send this table with one row per case. Add a screenshot or curl output for every **Fail**.

| Case | Result (Pass/Fail/Blocked) | What you saw (expected vs actual) | Evidence |
|---|---|---|---|
| T1 Role visibility matrix | | | |
| T2 Leave trip zero-balance | | | |
| T3 Leave non-zero / owner / server 400 | | | |
| T4 Archive confirmation / read-only UI | | | |
| T5 Archived API authority / reads | | | |
| T6 Refund modal validation / partial refund | | | |
| T7 Stale refund cap / fully refunded | | | |
| T8 Loan refund / spending exclusion | | | |
| T9 Refund eligibility / roles | | | |
| T10 Adjustment modal / creation | | | |
| T11 Adjustment roles / server guards | | | |
| T12 Dashboard summary / single request | | | |
| T13 Summary endpoint contract / auth | | | |
| T14 refundedTotal / summary rules / no writes | | | |
| T15 Migration / indexes | | | |
| T16 Tied-timestamp ordering | | | |
| T17 Shared vectors (optional) | | | |
| T18 Summary error/retry (optional) | | | |
| T19 Modal keyboard / 390 px (optional) | | | |

For each **Fail** also give:

- exact step number and screen/URL (or curl command);
- expected vs actual text, HTTP status, and error message;
- the relevant trip/event/member ID and account email;
- whether you tested the dev stack (`:5173`/`:3000`);
- browser and operating system;
- time of failure (include the `requestId` from an API error response if present).

**Overall verdict:** Ready / Not ready for Phase 3 — with the three most
important problems first.

`Phase 3 manual verification: PASS / FAIL — commit <short-hash>, tested by <name>, date <YYYY-MM-DD>.`

---

## G. If something goes wrong

### Common responses in this build

| Situation | Status | Message shown / returned |
|---|---|---|
| Login with wrong password or unknown email | 401 | `Invalid credentials` |
| Add unknown or already-active member | 409 | `User could not be added to this trip` |
| Leave with non-zero balance | 400 | `Cannot leave this trip with a non-zero balance. Settle your balance first.` |
| OWNER tries to leave | 400 | `The trip OWNER cannot leave. Transfer ownership or archive the trip first.` |
| Non-owner archive attempt | 403 | `Insufficient permissions. Required: OWNER, your role: MEMBER` |
| Write to archived trip | 409 | `Trip is archived and read-only` |
| Refund cumulative cap exceeded | 400 | `Cumulative refunds cannot exceed the original event amount (<originalMinor>)` |
| Adjustment postings do not sum to zero | 422 | `Postings do not balance: sum is <sum> (expected 0)` |
| Adjustment with caller-supplied `amount` | 400 | Validation error mentions `amount` |
| Wrong role for adjustment | 403 | `Insufficient permissions. Required: ADMIN, your role: MEMBER` |
| Non-member / left member summary or route | 403 | `You are not a member of this trip` |
| Unknown trip summary | 403 | `You are not a member of this trip` (RolesGuard runs first) |
| Summary without authentication | 401 | `Unauthorized` |
| Former member opens trip detail | 404 | `Trip not found` → UI `We could not load this trip.` |
| Throttled (global or production auth) | 429 | `ThrottlerException: Too Many Requests` — wait 60 s or restart the local backend |

### Signed-out / redirect behaviour

- Protected routes require a session; an expired/invalid access token triggers one silent
  refresh. If refresh fails, the app clears `tally-auth` and redirects to `/login`.
- Leaving a trip removes it from `GET /trips`; opening it directly returns the
  error card `We could not load this trip.`
- `[API]` access tokens live 15 minutes in development. If a call unexpectedly
  returns `401 Unauthorized`, run `login_all` in the D2 shell and retry.

### Clear local state / reset everything (LOCAL ONLY)

```bash
# 1. Dev stack: stop `pnpm dev`, reset only the local dev database, re-migrate:
dropdb --if-exists tally_dev && createdb tally_dev
pnpm --filter backend exec prisma migrate deploy
# Restart `pnpm dev`; then repeat sections C and D (including D3 fixture).
```

Clear browser state with a fresh profile or delete localStorage keys
`tally-auth` and `tally-theme` for `http://localhost:5173`.

If a port is busy, stop the conflicting process; dev uses `3000` and `5173`.
If the dashboard cards show an error, confirm the backend is running and
retry from the card or reload.

---

## H. Not defects

These are approved boundaries and accepted trade-offs. Do not report them as
failures.

- **Archived trips cannot be unarchived.** There is no unarchive UI or
  endpoint; the archive confirmation says so before confirming.
- **Older clients can still attempt archived writes.** The backend still
  rejects them with `409 Trip is archived and read-only`; hiding controls is
  client convenience, not the authority.
- **No server-provided per-member breakdowns in event responses.** Phase 3
  exports shared share-resolution vectors instead; `EventDetailsModal` uses
  persisted event metadata with a ledger fallback for older events.
- **No `Posting.tripId` column or trip-scoped posting index.** The trip ledger
  joins postings through trip members; the local EXPLAIN result is recorded in
  the Phase 3 plan completion record, with a follow-up only if `Posting` grows
  much larger.
- **`refundedTotal` is advisory for UI caps.** Concurrent refunds can make the
  cached remaining amount stale; the server enforces the cap and returns the
  cumulative-cap 400 (T7). The message includes the original amount in minor
  units, e.g. `(100000)`.
- **VIEWER sees Leave trip; OWNER does not.** Backend leave allows VIEWER+ and
  rejects the OWNER; leave is hidden for OWNER and archived trips.
- **Summary returns 403 for unknown trips and non-members.** `RolesGuard`
  resolves membership before the handler; trip detail returns 404 to
  non-members.
- **Summary excludes loans, repayments, settlements and adjustments from
  spending.** Refunds reduce only `SHARED_EXPENSE` originals; refunds of loans
  are allowed but ignored for spending; non-positive categories are dropped.
- **Spending can be zero after full refunds.** The dashboard shows
  `No shared spending yet. Add an expense and the breakdown will appear here.`
  and drops zero/negative categories.
- **Dashboard Latest shows at most five events.** Full history is on Expenses.
- **No trip-list spend totals.** Adding spend totals to `TripsListPage` is a
  documented follow-up; Phase 3 only adds the summary endpoint.
- **No Phase 4/5 scope.** Visual polish, Playwright visual regression, live
  Neon/Render/Vercel verification, backup/restore drills and release sign-off
  are later work; this plan is local only.
- **No seed script.** Accounts, trips and events are created via the app/API
  as described above.

---

## I. Notes for the tester

- This is a **local development build**, not the hosted production site. Never
  run the SQL, delete or reset commands against a shared or production
  database.
- Use only the invented accounts/emails/trips above. Passwords are test-only.
- Keep the D2 terminal session open; `[API]`/`[DB]` commands rely on exported
  variables in that shell. Run `login_all` if tokens expire.
- API amounts are **minor units** (`100000` = `Rs 1,000`); UI amount inputs are
  **major units** (`1000` = `Rs 1,000` displayed).
- Dates show as **Today**, **Yesterday**, or short dates in your local
  timezone; exact `<date>` labels in expectations are not the focus.
- T2–T3 are one continuous **Leave Lab** scenario; T4–T5 are one continuous
  **Archive Lab** scenario; T6–T8 are one continuous **Refund Lab** scenario;
  T10–T11 share **Adjustment Lab**. Do not reset between them.
- T14 expects the Refund Lab scenario to have completed; T13 expects Bob to
  have left Leave Lab in T2 and Archive Lab to be archived in T4.
- The SQL in sections B/D/E is **local test fixtures/checks only**; never run
  it on production or shared data.
- Keep relevant trip/event/member IDs in the report when a case fails.
