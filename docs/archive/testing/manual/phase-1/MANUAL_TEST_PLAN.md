# Manual Test Plan — Tally v1.1 Phase 1

**Build under test:** `feat/v1.1-phase1-remediation`, last Phase 1 commit `9a474be`
(P1.1 through P1.3B; 12 migrations, no seed script).
**Audience:** a tester who has not read the code. Browser cases are marked `[UI]`.
Cases marked `[API]`, `[DB]` or `[DEV]` are developer checks that need a terminal because
the Phase 1 UI does not expose every feature (refund, adjustment, archive, leave trip are
Phase 3 UI work).
**Purpose:** confirm the Phase 1 correctness, security and operations fixes: complete-set
password recovery with inline errors and one-time reset tokens; the leave-zero-balance
guard; archived-trip read-only policy and `SETTLED` removal; refund integrity at service
and database layers; adjustment amount derived from postings; refresh-token reuse
detection and atomic rotation; D1/D2/D3 (triggers + conditional revoke, `BalanceSnapshot`
removed, Node 24); CSP at Vercel/nginx; production throttling and accurate ops docs.
**Time:** about 60–90 minutes for all 36 cases.
**Environment:** local development only. Use the invented accounts and data below.
Never run commands from this plan against a shared, staging or production database.

Send back the report table in section F. A **Fail** needs the exact step, expected vs
actual, and a screenshot/curl output.

---

## A. What you need

| Tool | Version | Check |
|---|---|---|
| Git | 2.40+ | `git --version` |
| Node.js | 24 (`.nvmrc`) | `nvm use && node -v` |
| pnpm | 10 (`packageJson` pins it) | `pnpm -v` |
| PostgreSQL 16 | local server for the dev stack | `psql --version` |
| Docker Desktop | current, running | `docker version` |
| curl + jq | any current version | `curl --version && jq --version` |

You need a repository checkout, terminal access for the `[SETUP]`/`[API]`/`[DB]`/`[DEV]`
checks, and a fresh browser profile (or normal logout/login between accounts).

Legend used in section E:

- `[UI]` — browser only.
- `[API]` — `curl` against the local dev API (`http://localhost:3000`).
- `[DB]` — `psql` against the disposable Docker Compose database (`localhost:5433`).
- `[DEV]` — inspect the repository or local containers.

---

## B. Start the system

Run everything from the repository root. Two local stacks are used:

- **Dev stack** (`http://localhost:5173` + `http://localhost:3000`) for functional
  cases T1–T28. Auth-specific throttling is skipped in development.
- **Production-like Compose stack** (`http://localhost:8080`) for CSP, `NODE_ENV`,
  production throttling and Node 24 cases (T26 `[DB]`, T28–T35). It runs the built
  nginx SPA and API with `NODE_ENV=production`, so auth rate limits are active.

### B1. Clean local dev database and start the dev stack

```bash
git switch feat/v1.1-phase1-remediation
git rev-parse --short HEAD          # expect 9a474be (or later commit containing Phase 1)
nvm use                             # Node 24
pnpm install

# LOCAL ONLY — reset the local dev database from a clean state:
dropdb --if-exists tally_dev && createdb tally_dev

cp backend/.env.example backend/.env   # only if backend/.env does not exist yet
```

Set these values in `backend/.env` (replace `YOUR_USER` with your local OS user):

```dotenv
DATABASE_URL=postgresql://YOUR_USER@localhost:5432/tally_dev
JWT_SECRET=local-phase1-test-secret-change-me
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

- `migrate deploy` applies **12 migrations** on a clean database:
  `20260730100000_init`, `20260730110000_enforce_invariants`,
  `20260802100000_add_auth_and_roles`, `20260802172804_add_refresh_tokens`,
  `20260804000000_add_security_questions_and_password_reset`,
  `20260804120000_add_event_metadata`, `20261216120000_enforce_member_leave_zero_balance`,
  `20261216130000_remove_settled_trip_status`,
  `20261216140000_enforce_refund_and_posting_integrity`,
  `20261216150000_add_refresh_token_family_id`,
  `20261216160000_conditional_revoke_append_only_privileges`,
  `20261216170000_drop_balance_snapshot`.
  There is **no seed script**; all accounts/trips are created in sections C and D.
- `migrate status` says `Database schema is up to date!`.
- Backend listens on `http://localhost:3000`; Vite on `http://localhost:5173`.
- `curl -s http://localhost:3000/health` returns 200 with `status: "ok"`.
- Expected non-errors: Vite dev server does **not** send CSP headers; auth-specific
  throttling is skipped in development; Sentry is disabled without a DSN.

### B2. Start the production-like Compose stack and local DB fixture [SETUP]

```bash
docker compose down -v               # LOCAL Compose volume only
docker compose up --build -d
docker compose ps                    # db healthy, backend healthy, frontend running
curl -s http://localhost:8080/api/health
curl -s http://localhost:8080/api/health/ready
```

Expected: SPA + API respond at `http://localhost:8080` (nginx proxies `/api` to the
backend); images build from `node:24-alpine`; migrations apply; backend runs with
`NODE_ENV=production` (auth throttling active — keep auth attempts in section E's
production case last or wait 60 s between them).

Create the disposable database fixture used by `[DB]` trigger checks. This is **test
fixture only** and runs against the local Compose database (`localhost:5433`, user
`tally`, database `tally`):

```bash
docker compose exec -T db psql -U tally -d tally -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
INSERT INTO "User" ("id", "name", "email", "passwordHash") VALUES
  ('mt-user', 'Manual Test', 'manual-test@example.com', 'fixture'),
  ('mt-user-2', 'Manual Test Two', 'manual-test-2@example.com', 'fixture')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Trip" ("id", "name", "createdById") VALUES
  ('mt-trip', 'Manual Test Trip', 'mt-user'),
  ('mt-trip-2', 'Manual Test Trip 2', 'mt-user')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Member" ("id", "tripId", "userId", "role") VALUES
  ('mt-member-a', 'mt-trip', 'mt-user', 'OWNER'),
  ('mt-member-b', 'mt-trip', 'mt-user-2', 'MEMBER'),
  ('mt-member-other', 'mt-trip-2', 'mt-user-2', 'OWNER')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "BusinessEvent" ("id", "tripId", "type", "amount", "createdById") VALUES
  ('mt-event', 'mt-trip', 'SHARED_EXPENSE', 100, 'mt-user'),
  ('mt-adjust', 'mt-trip', 'ADJUSTMENT', 50, 'mt-user')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Posting" ("id", "businessEventId", "memberId", "amount") VALUES
  ('mt-posting-a', 'mt-event', 'mt-member-a', 100),
  ('mt-posting-b', 'mt-event', 'mt-member-b', -100),
  ('mt-adjust-a', 'mt-adjust', 'mt-member-a', 50),
  ('mt-adjust-b', 'mt-adjust', 'mt-member-b', -50)
ON CONFLICT ("id") DO NOTHING;
COMMIT;
SQL
```

Expected: `COMMIT`; fixture rows are idempotent and safe to re-run. Note
`Member mt-member-b` has a non-zero balance (`-150`: `-100` from `mt-event` plus
`-50` from `mt-adjust`) and both business events have balanced postings.

---

## C. Create the test accounts

Registration only creates the account; it does not sign the user in. For each row below:

1. Open `http://localhost:5173/register` (**Create your account**).
2. Enter **Full name**, **Email**, **Password**, **Confirm password**.
3. Under **Security questions — used to recover your account**, choose **Security
   question 1** / **Answer 1** and **Security question 2** / **Answer 2** (two different
   questions, answers at least 3 characters).
4. Click **Create account**.
5. Expected: redirected to `/login` with the banner
   `Account created — sign in to continue.`

### Account summary

| Name | Email | Password | Q1 / A1 | Q2 / A2 | Used for |
|---|---|---|---|---|---|
| Alice Owner | `tally.alice@example.com` | `TallyPass123` | In which city were you born? / `Kandy` | What was the name of your first pet? / `Fluffy` | OWNER of main/demo trips; API setup |
| Bob Member | `tally.bob@example.com` | `TallyPass123` | What was the name of your first pet? / `Rex` | What was the name of your elementary school? / `Hill School` | MEMBER in trips; leave/archive/roles |
| Charlie Viewer | `tally.charlie@example.com` | `TallyPass123` | What was the make and model of your first car? / `Toyota Corolla` | What is the title of your favourite movie? / `Inception` | VIEWER in main trip; settings case |
| Rita Recovery | `tally.rita@example.com` | `TallyPass123` | In which city were you born? / `Colombo` | What was the name of your first pet? / `Biscuit` | recovery flow only (password changes) |
| Dana Sessions | `tally.dana@example.com` | `TallyPass123` | What is the title of your favourite movie? / `Interstellar` | In which city were you born? / `Galle` | refresh/change-password sessions |
| Evan Addable | `tally.evan@example.com` | `TallyPass123` | What was the make and model of your first car? / `Honda Civic` | What was the name of your elementary school? / `Lake School` | add-member success (T8) |

Answers are trimmed and compared case-insensitively by the backend. Email is normalized
to lowercase.

---

## D. Prepare the test data

### D1. Baseline trip through the browser [UI, product behaviour]

Sign in as **Alice** at `http://localhost:5173/login`:

1. On **Your Trips**, click **+ New trip**. In the **New trip** modal enter Trip name
   `Phase1 Main Trip`, Description `Phase 1 baseline`, Currency
   `LKR — Sri Lankan Rupee`, click **Create trip**.
   **Expected:** toast `Trip "Phase1 Main Trip" created!`; navigates to the trip overview.
2. Click **Add member**, enter Email address `tally.bob@example.com`, Role
   `Member — can add expenses`, click **Add member**.
   **Expected:** toast `tally.bob@example.com added to trip!`.
3. Repeat **Add member** for `tally.charlie@example.com` with Role
   `Viewer — read only`; expected toast `tally.charlie@example.com added to trip!`.
4. Click **Add expense**. In the **Add expense** modal enter Amount (LKR) `3000`,
   Description `Hotel`, Category `Stay`; under **Who paid** select **Alice** (auto-fills
   the total, shows `Payer amounts cover the full total ✓`); leave **Split method** on
   **Equal** with all three people selected (shows `Rs 1,000 per person (3 of 3)`); click
   **Add expense**.
   **Expected:** toast `Expense added!`; modal closes.

Baseline data now exists:

| Member | Role in Phase1 Main Trip | Balance after baseline expense |
|---|---|---|
| Alice | OWNER | Should receive `+ Rs 2,000` |
| Bob | MEMBER | Owes `− Rs 1,000` |
| Charlie | VIEWER | Owes `− Rs 1,000` |

Check `/trips/<main-id>` (Spent together `Rs 3,000`, Alice **You are owed** `Rs 2,000`),
`/trips/<main-id>/balances` (**Trip Balances** → **Member positions**), and
`/trips/<main-id>/settle` (**Settle up**: Bob pays Alice `Rs 1,000`; Charlie pays Alice
`Rs 1,000`). Total sum is always zero.

### D2. Shell session and lab trips [SETUP, test fixtures]

Open a terminal in the repository root and keep this same shell session for all `[API]`
cases. These helpers create reusable variables and disposable lab trips; they are test
fixtures, not product behaviour. Run against a **clean** dev database (section B1).

```bash
export API=http://localhost:3000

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

ALICE_TOKEN=$(login_json tally.alice@example.com TallyPass123 | jq -r .accessToken)
BOB_TOKEN=$(login_json tally.bob@example.com TallyPass123 | jq -r .accessToken)
CHARLIE_TOKEN=$(login_json tally.charlie@example.com TallyPass123 | jq -r .accessToken)

MAIN_TRIP_ID=$(get_json "$ALICE_TOKEN" /trips \
  | jq -r '.[] | select(.name=="Phase1 Main Trip") | .id' | head -1)
MAIN_TRIP_JSON=$(get_json "$ALICE_TOKEN" "/trips/$MAIN_TRIP_ID")
ALICE_MEMBER_ID=$(echo "$MAIN_TRIP_JSON" | jq -r '.members[] | select(.user.email=="tally.alice@example.com") | .id')
BOB_MEMBER_ID=$(echo "$MAIN_TRIP_JSON" | jq -r '.members[] | select(.user.email=="tally.bob@example.com") | .id')
CHARLIE_MEMBER_ID=$(echo "$MAIN_TRIP_JSON" | jq -r '.members[] | select(.user.email=="tally.charlie@example.com") | .id')
MAIN_EXPENSE_ID=$(get_json "$ALICE_TOKEN" "/trips/$MAIN_TRIP_ID/events?pageSize=100" \
  | jq -r '.items[] | select(.type=="SHARED_EXPENSE" and .notes=="Hotel") | .id' | head -1)

# Leave Lab: Alice owner + Bob member, one Rs 1,000 expense split equally (Bob owes Rs 500).
LEAVE_JSON=$(post_json "$ALICE_TOKEN" /trips '{"name":"Leave Lab"}')
LEAVE_TRIP_ID=$(echo "$LEAVE_JSON" | jq -r .id)
LEAVE_ALICE_MEMBER_ID=$(echo "$LEAVE_JSON" | jq -r '.members[0].id')
LEAVE_BOB_MEMBER_ID=$(post_json "$ALICE_TOKEN" "/trips/$LEAVE_TRIP_ID/members" \
  '{"email":"tally.bob@example.com","role":"MEMBER"}' | jq -r .id)
post_json "$ALICE_TOKEN" "/trips/$LEAVE_TRIP_ID/events/shared-expense" \
  "{\"amount\":100000,\"payers\":[{\"memberId\":\"$LEAVE_ALICE_MEMBER_ID\",\"amountPaid\":100000}],\"split\":{\"method\":\"EQUAL\",\"participantIds\":[\"$LEAVE_ALICE_MEMBER_ID\",\"$LEAVE_BOB_MEMBER_ID\"]},\"notes\":\"Leave lab dinner\"}" >/dev/null

# Archive Lab: Alice owner + Bob member, one Rs 1,000 expense split equally.
ARCHIVE_JSON=$(post_json "$ALICE_TOKEN" /trips '{"name":"Archive Lab"}')
ARCHIVE_TRIP_ID=$(echo "$ARCHIVE_JSON" | jq -r .id)
ARCHIVE_ALICE_MEMBER_ID=$(echo "$ARCHIVE_JSON" | jq -r '.members[0].id')
ARCHIVE_BOB_MEMBER_ID=$(post_json "$ALICE_TOKEN" "/trips/$ARCHIVE_TRIP_ID/members" \
  '{"email":"tally.bob@example.com","role":"MEMBER"}' | jq -r .id)
ARCHIVE_EXPENSE_ID=$(post_json "$ALICE_TOKEN" "/trips/$ARCHIVE_TRIP_ID/events/shared-expense" \
  "{\"amount\":100000,\"payers\":[{\"memberId\":\"$ARCHIVE_ALICE_MEMBER_ID\",\"amountPaid\":100000}],\"split\":{\"method\":\"EQUAL\",\"participantIds\":[\"$ARCHIVE_ALICE_MEMBER_ID\",\"$ARCHIVE_BOB_MEMBER_ID\"]},\"notes\":\"Archive lab dinner\"}" | jq -r .id)

# Refund Lab: Alice owner + Bob member, one Rs 1,000 expense split equally.
REFUND_JSON=$(post_json "$ALICE_TOKEN" /trips '{"name":"Refund Lab"}')
REFUND_TRIP_ID=$(echo "$REFUND_JSON" | jq -r .id)
REFUND_ALICE_MEMBER_ID=$(echo "$REFUND_JSON" | jq -r '.members[0].id')
REFUND_BOB_MEMBER_ID=$(post_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/members" \
  '{"email":"tally.bob@example.com","role":"MEMBER"}' | jq -r .id)
REFUND_SOURCE_ID=$(post_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/events/shared-expense" \
  "{\"amount\":100000,\"payers\":[{\"memberId\":\"$REFUND_ALICE_MEMBER_ID\",\"amountPaid\":100000}],\"split\":{\"method\":\"EQUAL\",\"participantIds\":[\"$REFUND_ALICE_MEMBER_ID\",\"$REFUND_BOB_MEMBER_ID\"]},\"notes\":\"Refund lab dinner\"}" | jq -r .id)

# Adjustment Lab: Alice owner + Bob and Charlie members, no events yet.
ADJ_JSON=$(post_json "$ALICE_TOKEN" /trips '{"name":"Adjustment Lab"}')
ADJ_TRIP_ID=$(echo "$ADJ_JSON" | jq -r .id)
ADJ_ALICE_ID=$(echo "$ADJ_JSON" | jq -r '.members[0].id')
ADJ_BOB_ID=$(post_json "$ALICE_TOKEN" "/trips/$ADJ_TRIP_ID/members" \
  '{"email":"tally.bob@example.com","role":"MEMBER"}' | jq -r .id)
ADJ_CHARLIE_ID=$(post_json "$ALICE_TOKEN" "/trips/$ADJ_TRIP_ID/members" \
  '{"email":"tally.charlie@example.com","role":"MEMBER"}' | jq -r .id)

echo "MAIN=$MAIN_TRIP_ID LEAVE=$LEAVE_TRIP_ID ARCHIVE=$ARCHIVE_TRIP_ID REFUND=$REFUND_TRIP_ID ADJ=$ADJ_TRIP_ID"
echo "MAIN_EXPENSE=$MAIN_EXPENSE_ID ARCHIVE_EXPENSE=$ARCHIVE_EXPENSE_ID REFUND_SOURCE=$REFUND_SOURCE_ID"
```

Expected: all five trip IDs and three event IDs are non-empty. If a variable is `null`,
confirm section C accounts and section D1 baseline trip exist. To re-run the plan, reset
the dev database from section B1 first.

> **Units:** API amounts are minor units for LKR (`100` = `Rs 1`; `100000` = `Rs 1,000`).
> The UI takes major units (`3000` = `Rs 3,000`).

---

## E. Test cases

Record **Pass** or **Fail** for each case. Cases T1–T36 run in order unless marked
optional; T16–T18 are one continuous Refund Lab scenario, and T23–T25 are continuous
session scenarios. Keep the D2 shell variables in the same terminal.

### P1.1 — Recovery flow hardening and D6 enumeration posture

#### T1 — Unknown-email recovery response is explicit (D6 accepted behaviour) `[UI]`

| Step | Expected |
|---|---|
| Open `http://localhost:5173/forgot-password` (or click **Forgot password?** on `/login`) | Heading **Forgot your password?**, subtitle **Enter your email to recover your account** |
| Enter `nobody@example.com`, click **Continue** | Inline alert `No account was found with this email`; stays on `/forgot-password`; no redirect to `/login`. DevTools response for `POST /api/auth/forgot-password` is HTTP 200 with `{"found":false,"questions":[]}` |

This explicit disclosure is recorded as accepted D6 behaviour, not a defect.

#### T2 — Existing account shows its real security questions (D6 accepted behaviour) `[UI]`

| Step | Expected |
|---|---|
| On `/forgot-password`, enter `tally.rita@example.com`, click **Continue** | Page switches to heading **Answer your security questions**, subtitle **For tally.rita@example.com**, showing both stored questions: **In which city were you born?** and **What was the name of your first pet?** |
| Inspect the form | Two empty inputs with placeholder **Your answer**, button **Continue**, link-button **Use a different email**. Network `POST /api/auth/forgot-password` returns `found: true` with the real question text |

Account/question disclosure is accepted D6; do not report it as a leak.

#### T3 — Wrong recovery answers stay inline on the recovery page `[UI]`

| Step | Expected |
|---|---|
| Starting from T2 (Rita's questions loaded), enter `Colombo` for question 1 and `Wrong` for question 2, click **Continue** | Inline alert `Invalid email or security answers` |
| Observe URL, heading and Network tab | URL is still `/forgot-password`; heading is still **Answer your security questions**; no navigation to `/login`; only `POST /api/auth/verify-answers` (401) is called, no `/api/auth/refresh` |
| Clear answer 1 and click **Continue** | Client validation shows `An answer is required`; no request is sent |

#### T4 — Recovery happy path resets the password and revokes old sessions `[UI]` + `[API]`

Preparation in a separate private window or via terminal: sign in as Rita once so an old
refresh token exists:

```bash
RITA_OLD_REFRESH=$(login_json tally.rita@example.com TallyPass123 | jq -r .refreshToken)
```

| Step | Expected |
|---|---|
| On `/forgot-password` as Rita, submit both correct answers (`Colombo`, `Biscuit`) and click **Continue** | Heading **Set a new password**, subtitle **Choose a strong password you haven't used before**; fields **New password** and **Confirm password**; button **Reset password** |
| Enter `RecoveredPass123` in both fields and click **Reset password** | Heading **Password updated**, subtitle **Your password has been reset. You're all signed out of other devices.**, link **Sign in** → `/login` |
| Try signing in with old password `TallyPass123` | Inline alert `Invalid credentials`; stays on `/login` |
| Sign in with `RecoveredPass123` | Navigates to `/trips` |
| Run `req -X POST "$API/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$RITA_OLD_REFRESH\"}"` | HTTP 401 with message `Invalid refresh token` (old session revoked) |

#### T5 — Partial, duplicate, unknown and wrong answer sets are rejected `[API]`

Rita's password is now `RecoveredPass123`; answers are unchanged (`Colombo`, `Biscuit`).
Look up the current question IDs:

```bash
RITA_Q=$(curl -s -X POST "$API/auth/forgot-password" -H 'Content-Type: application/json' \
  -d '{"email":"tally.rita@example.com"}')
Q1=$(echo "$RITA_Q" | jq -r '.questions[0].id')
Q2=$(echo "$RITA_Q" | jq -r '.questions[1].id')
```

Run each request and record status/message:

```bash
# 1. Only one of two stored questions answered
req -X POST "$API/auth/verify-answers" -H 'Content-Type: application/json' \
  -d "{\"email\":\"tally.rita@example.com\",\"answers\":[{\"questionId\":\"$Q1\",\"answer\":\"Colombo\"}]}"

# 2. Duplicate question ID
req -X POST "$API/auth/verify-answers" -H 'Content-Type: application/json' \
  -d "{\"email\":\"tally.rita@example.com\",\"answers\":[{\"questionId\":\"$Q1\",\"answer\":\"Colombo\"},{\"questionId\":\"$Q1\",\"answer\":\"Colombo\"}]}"

# 3. Unknown ID replacing a stored question
req -X POST "$API/auth/verify-answers" -H 'Content-Type: application/json' \
  -d "{\"email\":\"tally.rita@example.com\",\"answers\":[{\"questionId\":\"$Q1\",\"answer\":\"Colombo\"},{\"questionId\":\"unknown-question-id\",\"answer\":\"Kandy\"}]}"

# 4. Extra unknown ID alongside the complete stored set
req -X POST "$API/auth/verify-answers" -H 'Content-Type: application/json' \
  -d "{\"email\":\"tally.rita@example.com\",\"answers\":[{\"questionId\":\"$Q1\",\"answer\":\"Colombo\"},{\"questionId\":\"$Q2\",\"answer\":\"Biscuit\"},{\"questionId\":\"unknown-question-id\",\"answer\":\"extra\"}]}"

# 5. Wrong answers
req -X POST "$API/auth/verify-answers" -H 'Content-Type: application/json' \
  -d "{\"email\":\"tally.rita@example.com\",\"answers\":[{\"questionId\":\"$Q1\",\"answer\":\"Wrong\"},{\"questionId\":\"$Q2\",\"answer\":\"Wrong\"}]}"
```

**Expected:** every request returns HTTP **401** with message
`Invalid email or security answers`; none returns a `resetToken`.

#### T6 — Reset token is single-use, replay is rejected, concurrent redemption succeeds once `[API]`

Use Rita; generate tokens with:

```bash
get_reset_token() {
  curl -s -X POST "$API/auth/verify-answers" -H 'Content-Type: application/json' \
    -d "{\"email\":\"tally.rita@example.com\",\"answers\":[{\"questionId\":\"$Q1\",\"answer\":\"Colombo\"},{\"questionId\":\"$Q2\",\"answer\":\"Biscuit\"}]}" \
    | jq -r .resetToken
}
TOKEN=$(get_reset_token)
```

| Step | Command / action | Expected |
|---|---|---|
| 1 | `req -X POST "$API/auth/reset-password" -H 'Content-Type: application/json' -d "{\"token\":\"$TOKEN\",\"password\":\"SingleUsePass123\"}"` | HTTP 200 `{"success":true}` |
| 2 | Replay same token with a different password: `req -X POST "$API/auth/reset-password" -H 'Content-Type: application/json' -d "{\"token\":\"$TOKEN\",\"password\":\"ReplayAttempt123\"}"` | HTTP 401 message `Invalid or expired reset token` |
| 3 | Login with `SingleUsePass123` | HTTP 200 (new password works) |
| 4 | Login with `ReplayAttempt123` and `RecoveredPass123` | Both HTTP 401 `Invalid credentials` |
| 5 | `TOKEN2=$(get_reset_token)` | A fresh reset token is returned (non-empty) |
| 6 | Run two concurrent resets with `TOKEN2`:<br>`curl -s -o /tmp/tally-reset-a.json -w '%{http_code}' -X POST "$API/auth/reset-password" -H 'Content-Type: application/json' -d "{\"token\":\"$TOKEN2\",\"password\":\"ConcurrentPassA1\"}" > /tmp/tally-reset-a.code &`<br>`curl -s -o /tmp/tally-reset-b.json -w '%{http_code}' -X POST "$API/auth/reset-password" -H 'Content-Type: application/json' -d "{\"token\":\"$TOKEN2\",\"password\":\"ConcurrentPassB2\"}" > /tmp/tally-reset-b.code &`<br>`wait; cat /tmp/tally-reset-a.code /tmp/tally-reset-b.code; echo; cat /tmp/tally-reset-a.json /tmp/tally-reset-b.json` | Exactly **one** HTTP **200** and **one** HTTP **401** (`Invalid or expired reset token`); login works only with the winning response's password |
| 7 | Optional supersede check: `T3=$(get_reset_token); T4=$(get_reset_token)`; reset with `T3` → 401; reset with `T4` → 200 | A newer verification invalidates the earlier unused token |

#### T7 — Settings security questions validation and update `[UI]`

Sign in as Charlie (`tally.charlie@example.com` / `TallyPass123`), click the Settings icon
(aria-label **Settings**) → `/settings`.

| Step | Expected |
|---|---|
| Open `/settings` | Heading **Settings**, subtitle **Manage your account security and recovery options**; cards **Appearance**, **Change password**, **Security questions**; under **Security questions** the **Currently set up:** list shows Charlie's two original questions |
| In **Security questions**, enter wrong **Current password** `WrongPass123`, select Security question 1 `In which city were you born?`, Answer 1 `Galle`, Security question 2 `What is the title of your favourite movie?`, Answer 2 `Inception`, click **Save questions** | Alert `Current password is incorrect`; no success banner; questions unchanged |
| Enter correct **Current password** `TallyPass123`, set Q1 `In which city were you born?` / `Galle`, Q2 `What was the name of your elementary school?` / `Lake School`, click **Save questions** | Status message `Security questions updated.`; form resets |
| Reload `/settings` | **Currently set up:** now lists the two new questions |
| Attempt to select the same question for Q1 and Q2 (after changing Q1 back and forth) and submit valid answers | Inline validation `Choose two different security questions`; no request is sent |

#### T8 — Add-member failure is uniform for unknown and existing active accounts `[UI]`

Sign in as Alice, open `/trips/<MAIN_TRIP_ID>`, click **Add member**.

| Step | Expected |
|---|---|
| Enter `ghost@example.com` (Role **Member — can add expenses**), click **Add member** | Error toast `User could not be added to this trip`; modal stays open; no member added (HTTP 409 under the hood) |
| Enter `tally.charlie@example.com` (already an active VIEWER), click **Add member** | Same error toast `User could not be added to this trip`; no duplicate member or role change |
| Enter `tally.evan@example.com` (Role **Member — can add expenses**), click **Add member** | Success toast `tally.evan@example.com added to trip!`; modal closes; Evan appears with balance 0. A successful add proves the account exists — accepted D6 lower-risk behaviour because this route requires trip ADMIN+ |

### P1.2A — Leaving with a non-zero balance

#### T9 — Leaving is blocked with a non-zero balance `[API]`

Bob is a MEMBER in **Leave Lab** and owes `Rs 500` (`-50000` minor).

| Step | Command | Expected |
|---|---|---|
| 1 | `get_json "$ALICE_TOKEN" "/trips/$LEAVE_TRIP_ID/ledger/balances" \| jq '{totalSum, balances: [.balances[] \| {userName, balance}]}'` | `totalSum: 0`; Alice `+50000`, Bob `-50000` |
| 2 | `req -X POST "$API/trips/$LEAVE_TRIP_ID/members/leave" -H "Authorization: Bearer $BOB_TOKEN"` | HTTP 400, message `Cannot leave this trip with a non-zero balance. Settle your balance first.` |
| 3 | `get_json "$ALICE_TOKEN" "/trips/$LEAVE_TRIP_ID/members" \| jq '[.[] \| .user.email]'` | Bob is still listed as an active member |

#### T10 — Database trigger blocks a non-zero leave `[DB]`

Run against the local Compose database fixture from B2 (`mt-member-b` has balance `-150`):

```bash
docker compose exec -T db psql -U tally -d tally -c \
  "UPDATE \"Member\" SET \"leftAt\" = NOW() WHERE id = 'mt-member-b';"
```

**Expected:** the statement fails with
`ERROR: Accounting invariant violation: member mt-member-b cannot leave trip mt-trip with non-zero balance (balance: -150).`
The member row is unchanged (`leftAt` remains null). This is the database backstop when
the service is bypassed.

#### T11 — Leaving at zero balance succeeds and keeps totalSum zero `[API]`

Continue in **Leave Lab**:

| Step | Command / action | Expected |
|---|---|---|
| 1 | Settle Bob's `Rs 500` debt via Alice: `req -X POST "$API/trips/$LEAVE_TRIP_ID/events/cash-movement" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' -d "{\"cashPayerMemberId\":\"$LEAVE_BOB_MEMBER_ID\",\"cashReceiverMemberId\":\"$LEAVE_ALICE_MEMBER_ID\",\"amount\":50000,\"type\":\"SETTLEMENT\"}"` | HTTP 201; event type `SETTLEMENT`; Bob's balance becomes `0` |
| 2 | `get_json "$ALICE_TOKEN" "/trips/$LEAVE_TRIP_ID/ledger/balances" \| jq '{totalSum, balances: [.balances[] \| {userName, balance}]}'` | `totalSum: 0`; Bob `0` |
| 3 | `req -X POST "$API/trips/$LEAVE_TRIP_ID/members/leave" -H "Authorization: Bearer $BOB_TOKEN"` | HTTP 200; member left |
| 4 | `get_json "$ALICE_TOKEN" "/trips/$LEAVE_TRIP_ID/members"` and balances again | Bob is absent from active members and balances; `totalSum` is still `0` |
| 5 | `req "$API/trips/$LEAVE_TRIP_ID" -H "Authorization: Bearer $BOB_TOKEN"` | HTTP 404 `Trip not found` for the former member |

#### T12 — Trip OWNER cannot leave `[API]`

| Command | Expected |
|---|---|
| `req -X POST "$API/trips/$LEAVE_TRIP_ID/members/leave" -H "Authorization: Bearer $ALICE_TOKEN"` | HTTP 400, message `The trip OWNER cannot leave. Transfer ownership or archive the trip first.` |

### P1.2B — Archived trip read-only policy and `SETTLED` removal

#### T13 — Archive is OWNER-only, idempotent, and all writes are rejected with 409 `[API]`

Use **Archive Lab** (Alice OWNER, Bob MEMBER, one Rs 1,000 expense split equally).

| Step | Command | Expected |
|---|---|---|
| 1 | Bob tries to archive: `req -X POST "$API/trips/$ARCHIVE_TRIP_ID/archive" -H "Authorization: Bearer $BOB_TOKEN"` | HTTP 403, message `Insufficient permissions. Required: OWNER, your role: MEMBER` |
| 2 | Alice archives: `req -X POST "$API/trips/$ARCHIVE_TRIP_ID/archive" -H "Authorization: Bearer $ALICE_TOKEN"` | HTTP 200; response `status: "ARCHIVED"` |
| 3 | Alice archives again | HTTP 200; still `ARCHIVED` (idempotent) |
| 4 | Attempt every write route below against `$ARCHIVE_TRIP_ID`: | Every response is HTTP **409** with message `Trip is archived and read-only` |

Write-route checks (run each; all must return `409 Trip is archived and read-only`):

```bash
# Shared expense
req -X POST "$API/trips/$ARCHIVE_TRIP_ID/events/shared-expense" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"amount\":10000,\"payers\":[{\"memberId\":\"$ARCHIVE_ALICE_MEMBER_ID\",\"amountPaid\":10000}],\"split\":{\"method\":\"EQUAL\",\"participantIds\":[\"$ARCHIVE_ALICE_MEMBER_ID\",\"$ARCHIVE_BOB_MEMBER_ID\"]}}"

# Loan
req -X POST "$API/trips/$ARCHIVE_TRIP_ID/events/loan" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"lenderMemberId\":\"$ARCHIVE_ALICE_MEMBER_ID\",\"borrowerMemberId\":\"$ARCHIVE_BOB_MEMBER_ID\",\"amount\":10000}"

# Cash movement
req -X POST "$API/trips/$ARCHIVE_TRIP_ID/events/cash-movement" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"cashPayerMemberId\":\"$ARCHIVE_BOB_MEMBER_ID\",\"cashReceiverMemberId\":\"$ARCHIVE_ALICE_MEMBER_ID\",\"amount\":10000,\"type\":\"SETTLEMENT\"}"

# Refund (valid source id; trip-writable check must reject first)
req -X POST "$API/trips/$ARCHIVE_TRIP_ID/events/refund" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"refundOfId\":\"$ARCHIVE_EXPENSE_ID\",\"refundAmount\":10000}"

# Adjustment
req -X POST "$API/trips/$ARCHIVE_TRIP_ID/events/adjustment" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"postings\":[{\"memberId\":\"$ARCHIVE_ALICE_MEMBER_ID\",\"amount\":10000},{\"memberId\":\"$ARCHIVE_BOB_MEMBER_ID\",\"amount\":-10000}]}"

# Add member
req -X POST "$API/trips/$ARCHIVE_TRIP_ID/members" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d '{"email":"tally.dana@example.com","role":"MEMBER"}'

# Leave trip (Bob)
req -X POST "$API/trips/$ARCHIVE_TRIP_ID/members/leave" -H "Authorization: Bearer $BOB_TOKEN"
```

Verify nothing was written and reads still work:

```bash
get_json "$ALICE_TOKEN" "/trips/$ARCHIVE_TRIP_ID/events" | jq '{total, types: [.items[].type]}'
get_json "$ALICE_TOKEN" "/trips/$ARCHIVE_TRIP_ID/members" | jq 'length'

for path in \
  "/trips/$ARCHIVE_TRIP_ID" \
  "/trips/$ARCHIVE_TRIP_ID/members" \
  "/trips/$ARCHIVE_TRIP_ID/events" \
  "/trips/$ARCHIVE_TRIP_ID/ledger/balances" \
  "/trips/$ARCHIVE_TRIP_ID/ledger" \
  "/trips/$ARCHIVE_TRIP_ID/settlements/suggestions"; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$API$path" -H "Authorization: Bearer $ALICE_TOKEN")
  echo "$code $path"
done
```

**Expected:** events `total` is still `1` (only the pre-archive `SHARED_EXPENSE`); members
length is still `2`; every read route returns `200`.

#### T14 — Archived trip UI shows the badge and rejects a write from the browser `[UI]`

Sign in as Alice and open `/trips`.

| Step | Expected |
|---|---|
| Look at **Your Trips** | An **Archived** section contains **Archive Lab** with badge **Archived**; active trips show **Active**; no trip shows **Settled** or any `SETTLED` status |
| Open **Archive Lab** (`/trips/<id>`) | Overview, Expenses, Balances, Ledger and Settle up pages remain readable with the existing event |
| Click **Add member**, enter `tally.dana@example.com`, click **Add member** | Error toast `Trip is archived and read-only`; modal stays open; member is not added |

#### T15 — `TripStatus.SETTLED` is fully removed `[DB]` + `[DEV]`

```bash
docker compose exec -T db psql -U tally -d tally -c 'SELECT enum_range(NULL::"TripStatus");'
grep -Rn "SETTLED" backend/src frontend/src backend/prisma/schema.prisma || echo "no SETTLED in app source"
```

**Expected:** enum output is `{ACTIVE,ARCHIVED}` (no `SETTLED`); grep prints
`no SETTLED in app source`. In the UI, only **Active** and **Archived** labels appear.

### P1.2C — Refund integrity (D5)

#### T16 — Refunds allowed for `SHARED_EXPENSE` and `LOAN`; disallowed source types rejected `[API]`

Use **Refund Lab** (`REFUND_SOURCE_ID`: `Rs 1,000` paid by Alice, split equally Alice/Bob
→ Alice `+50000`, Bob `-50000`). T16–T18 are one continuous scenario; keep the response
variables.

```bash
# 1. Partial refund of the shared expense
PARTIAL=$(post_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/events/refund" \
  "{\"refundOfId\":\"$REFUND_SOURCE_ID\",\"refundAmount\":50000,\"notes\":\"Partial refund\"}")
echo "$PARTIAL" | jq '{id,type,amount,refundOfId,metadata,postings}'
PARTIAL_ID=$(echo "$PARTIAL" | jq -r .id)

# 2. Create a Rs 400 loan (Bob lends Alice) and refund Rs 200 of it
LOAN=$(post_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/events/loan" \
  "{\"lenderMemberId\":\"$REFUND_BOB_MEMBER_ID\",\"borrowerMemberId\":\"$REFUND_ALICE_MEMBER_ID\",\"amount\":40000,\"notes\":\"Loan for refund\"}")
LOAN_ID=$(echo "$LOAN" | jq -r .id)
LOAN_REFUND=$(post_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/events/refund" \
  "{\"refundOfId\":\"$LOAN_ID\",\"refundAmount\":20000,\"notes\":\"Loan refund\"}")
echo "$LOAN_REFUND" | jq '{id,type,amount,refundOfId,postings}'

# 3. Refund of a REFUND source must be rejected
req -X POST "$API/trips/$REFUND_TRIP_ID/events/refund" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"refundOfId\":\"$PARTIAL_ID\",\"refundAmount\":1}"

# 4. Create a SETTLEMENT and try to refund it (must also be rejected)
SETTLEMENT=$(post_json "$ALICE_TOKEN" "/trips/$REFUND_TRIP_ID/events/cash-movement" \
  "{\"cashPayerMemberId\":\"$REFUND_BOB_MEMBER_ID\",\"cashReceiverMemberId\":\"$REFUND_ALICE_MEMBER_ID\",\"amount\":1000,\"type\":\"SETTLEMENT\",\"notes\":\"Refund disallowed source\"}")
SETTLEMENT_ID=$(echo "$SETTLEMENT" | jq -r .id)
req -X POST "$API/trips/$REFUND_TRIP_ID/events/refund" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"refundOfId\":\"$SETTLEMENT_ID\",\"refundAmount\":1}"
```

**Expected:**

- Partial refund: HTTP 201, `type: "REFUND"`, `amount: 50000`, `refundOfId` equals
  `$REFUND_SOURCE_ID`, metadata contains `refundedOfId` and `refundedAmount: 100000`;
  balances become Alice `+25000`, Bob `-25000`.
- Loan: HTTP 201 `type: "LOAN"`, postings Bob `+40000` / Alice `-40000`.
- Loan refund: HTTP 201, `type: "REFUND"`, `amount: 20000`, `refundOfId` equals
  `$LOAN_ID`; postings are proportional.
- Refund of REFUND and refund of SETTLEMENT: both HTTP **400**, message
  `Refunds are only allowed for SHARED_EXPENSE or LOAN events`.
- All balances still sum to zero.

#### T17 — Cumulative refund cap and per-refund cap `[API]`

Continue on **Refund Lab** (the shared-expense source has `50000` refunded of `100000`;
the loan source `$LOAN_ID` is `40000` with `20000` refunded).

```bash
# 1. Over the cumulative cap: 50001 more on the shared expense (remaining = 50000)
req -X POST "$API/trips/$REFUND_TRIP_ID/events/refund" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"refundOfId\":\"$REFUND_SOURCE_ID\",\"refundAmount\":50001}"

# 2. Refund exactly the remaining 50000 -> allowed
req -X POST "$API/trips/$REFUND_TRIP_ID/events/refund" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"refundOfId\":\"$REFUND_SOURCE_ID\",\"refundAmount\":50000}"

# 3. One more rupee -> rejected
req -X POST "$API/trips/$REFUND_TRIP_ID/events/refund" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"refundOfId\":\"$REFUND_SOURCE_ID\",\"refundAmount\":1}"

# 4. Single refund exceeding the original loan amount (40001 > 40000)
req -X POST "$API/trips/$REFUND_TRIP_ID/events/refund" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"refundOfId\":\"$LOAN_ID\",\"refundAmount\":40001}"
```

**Expected:**

1. HTTP **400**, message `Cumulative refunds cannot exceed the original event amount (100000)`.
2. HTTP **201**; source fully refunded; Alice/Bob shared-expense positions return to zero.
3. HTTP **400**, same cumulative-cap message.
4. HTTP **422**, message `Refund amount cannot exceed original amount` (posting engine cap).

#### T18 — Refund source must belong to the same trip `[API]`

Use the active **Adjustment Lab** (`$ADJ_TRIP_ID`) and the source event from **Refund Lab**:

```bash
req -X POST "$API/trips/$ADJ_TRIP_ID/events/refund" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"refundOfId\":\"$REFUND_SOURCE_ID\",\"refundAmount\":1000}"

req -X POST "$API/trips/$ADJ_TRIP_ID/events/refund" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' \
  -d '{"refundOfId":"missing-event-id","refundAmount":1000}'
```

**Expected:** both HTTP **404** with message
`Original business event <id> not found in this trip` (the first includes
`$REFUND_SOURCE_ID`, the second `missing-event-id`). Adjustment Lab still has no events
(`GET /trips/$ADJ_TRIP_ID/events` total `0`).

#### T19 — Database triggers reject raw SQL that bypasses the service layer `[DB]`

Run each block against the local Compose database fixture (`mt-event` is a `SHARED_EXPENSE`
of `100`; `mt-adjust` is an `ADJUSTMENT`; `mt-member-b` has postings in `mt-trip`):

```bash
# 1. Raw over-refund (cumulative cap)
docker compose exec -T db psql -U tally -d tally -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
INSERT INTO "BusinessEvent" ("id","tripId","type","amount","createdById","refundOfId")
VALUES ('mt-raw-refund','mt-trip','REFUND',101,'mt-user','mt-event');
ROLLBACK;
SQL

# 2. Raw refund whose source is an ADJUSTMENT (disallowed type)
docker compose exec -T db psql -U tally -d tally -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
INSERT INTO "BusinessEvent" ("id","tripId","type","amount","createdById","refundOfId")
VALUES ('mt-raw-refund-bad-type','mt-trip','REFUND',1,'mt-user','mt-adjust');
ROLLBACK;
SQL

# 3. Raw Posting whose member belongs to another trip
docker compose exec -T db psql -U tally -d tally -v ON_ERROR_STOP=1 <<'SQL'
BEGIN;
INSERT INTO "Posting" ("id","businessEventId","memberId","amount")
VALUES ('mt-cross-posting','mt-event','mt-member-other',100);
ROLLBACK;
SQL

# 4. Directly moving a member to another trip while they have postings
docker compose exec -T db psql -U tally -d tally -c \
  "UPDATE \"Member\" SET \"tripId\" = 'mt-trip-2' WHERE id = 'mt-member-b';"
```

**Expected (each statement fails, nothing is persisted):**

1. `ERROR: Accounting invariant violation: cumulative refunds (101 including this refund) for source BusinessEvent mt-event exceed its amount (100).`
2. `ERROR: Accounting invariant violation: refund source BusinessEvent mt-adjust has type ADJUSTMENT, but refunds are only allowed for SHARED_EXPENSE or LOAN events.`
3. `ERROR: Accounting invariant violation: Posting mt-cross-posting references member mt-member-other in trip mt-trip-2, but BusinessEvent mt-event belongs to trip mt-trip.`
4. `ERROR: Accounting invariant violation: Member mt-member-b cannot move to trip mt-trip-2 because existing Postings belong to another trip.`

Concurrent raw-refund serialization is covered by the automated
`backend/tests/refund-integrity.integration-spec.ts`; this manual case confirms the
migration triggers are installed and enforced in the local database.

### P1.2D — Adjustment amount semantics

#### T20 — Adjustment amount is derived from postings; caller-supplied amount rejected `[API]` + `[UI]`

Use **Adjustment Lab** (Alice OWNER, Bob and Charlie MEMBERs, no events yet).

```bash
ADJ_RESP=$(post_json "$ALICE_TOKEN" "/trips/$ADJ_TRIP_ID/events/adjustment" \
  "{\"postings\":[{\"memberId\":\"$ADJ_ALICE_ID\",\"amount\":60000},{\"memberId\":\"$ADJ_BOB_ID\",\"amount\":30000},{\"memberId\":\"$ADJ_CHARLIE_ID\",\"amount\":-90000}],\"notes\":\"Manual balance correction\"}")
echo "$ADJ_RESP" | jq '{id,type,amount,metadata}'
ADJ_ID=$(echo "$ADJ_RESP" | jq -r .id)
```

| Step | Action | Expected |
|---|---|---|
| 1 | Create adjustment with postings Alice `+60000`, Bob `+30000`, Charlie `-90000` and **no** `amount` field (above) | HTTP 201; `type: "ADJUSTMENT"`; `amount: 90000` (sum of positive postings `60000 + 30000`); metadata allocations match the three postings |
| 2 | Check balances: `get_json "$ALICE_TOKEN" "/trips/$ADJ_TRIP_ID/ledger/balances" \| jq '{totalSum, balances: [.balances[] \| {userName, balance}]}'` | `totalSum: 0`; Alice `+60000`, Bob `+30000`, Charlie `-90000` |
| 3 | Send a caller-supplied `amount` (even one matching the postings): `req -X POST "$API/trips/$ADJ_TRIP_ID/events/adjustment" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' -d "{\"amount\":90000,\"postings\":[{\"memberId\":\"$ADJ_ALICE_ID\",\"amount\":60000},{\"memberId\":\"$ADJ_BOB_ID\",\"amount\":30000},{\"memberId\":\"$ADJ_CHARLIE_ID\",\"amount\":-90000}]}"` | HTTP **400** validation error whose message mentions `amount` (extra non-whitelisted property); no second event is created (`GET /trips/$ADJ_TRIP_ID/events` total still `1`) |
| 4 | `[UI]` Sign in as Alice, open `/trips/<ADJ_TRIP_ID>/expenses` | Row title **Manual balance correction**, meta includes **Adjustment** and `recorded by Alice`, amount `Rs 900` |
| 5 | Click the row | Modal title **Adjustment details**; section **Applies a balance adjustment of** listing Alice `+ Rs 600`, Bob `+ Rs 300`, Charlie `− Rs 900`; total `Rs 900` |

#### T21 — Adjustment validation: zero-sum and ADMIN+ role guard `[API]`

| Step | Command | Expected |
|---|---|---|
| 1 | Alice posts an unbalanced adjustment: `req -X POST "$API/trips/$ADJ_TRIP_ID/events/adjustment" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json' -d "{\"postings\":[{\"memberId\":\"$ADJ_ALICE_ID\",\"amount\":15000},{\"memberId\":\"$ADJ_BOB_ID\",\"amount\":-10000}]}"` | HTTP **422**, message `Postings do not balance: sum is 5000 (expected 0)`; no event created |
| 2 | Bob (MEMBER) posts a balanced adjustment: `req -X POST "$API/trips/$ADJ_TRIP_ID/events/adjustment" -H "Authorization: Bearer $BOB_TOKEN" -H 'Content-Type: application/json' -d "{\"postings\":[{\"memberId\":\"$ADJ_ALICE_ID\",\"amount\":10000},{\"memberId\":\"$ADJ_BOB_ID\",\"amount\":-10000}]}"` | HTTP **403**, message `Insufficient permissions. Required: ADMIN, your role: MEMBER`; no event created |

(OWNER passes the `ADMIN` guard because roles are hierarchical; Member fails.)

### P1.2E — Refresh-token reuse detection and atomic rotation

#### T22 — The SPA silently refreshes an expired/invalid access token `[UI]`

Use **Dana** (`tally.dana@example.com` / `TallyPass123`) in the browser at
`http://localhost:5173`:

| Step | Expected |
|---|---|
| Sign in as Dana → `/trips`; open DevTools → Application → Local Storage → `http://localhost:5173` → key `tally-auth` | JSON contains `state.token`, `state.refreshToken`, `state.isAuthenticated: true`, and `state.user.email = tally.dana@example.com` |
| Edit `tally-auth`: replace only the `state.token` string value with `"broken-token"`, keep `refreshToken` valid; reload `/trips` | Page loads normally, stays signed in (no redirect to `/login`) |
| Look at Network tab | `GET /api/trips` returns 401, then `POST /api/auth/refresh` returns 200, then `GET /api/trips` is retried with 200 |
| Re-open `tally-auth` in localStorage | `state.token` is no longer `broken-token` and `state.refreshToken` has rotated to a new value |

#### T23 — Replaying a rotated refresh token revokes its family, not other logins `[API]`

Use Dana; note T23–T25 are continuous session checks (T25 changes Dana's password).

```bash
DANA_A=$(login_json tally.dana@example.com TallyPass123)
A1=$(echo "$DANA_A" | jq -r .refreshToken)
DANA_B=$(login_json tally.dana@example.com TallyPass123)
B1=$(echo "$DANA_B" | jq -r .refreshToken)
```

| Step | Command | Expected |
|---|---|---|
| 1 | Rotate A1: `R=$(curl -s -X POST "$API/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$A1\"}")`; `A2=$(echo "$R" \| jq -r .refreshToken)` | HTTP 200; `A2` differs from `A1`; response has new `accessToken` and Dana's user |
| 2 | Replay A1 immediately (inside default 10000 ms `REFRESH_REPLAY_GRACE_MS` grace): `req -X POST "$API/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$A1\"}"` | HTTP 401, message `Invalid refresh token`; old token remains unusable, family not revoked |
| 3 | Try A2 (active child inside grace): `R2=$(curl -s -X POST "$API/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$A2\"}")`; `A3=$(echo "$R2" \| jq -r .refreshToken)` | HTTP 200; returns new valid child `A3` (`A3 != A2`) — grace kept the winning child valid |
| 4 | Wait past the grace window (`sleep 11`), then replay A1: `req -X POST "$API/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$A1\"}"` | HTTP 401, message `Invalid refresh token`; family revoked (reuse detected after grace) |
| 5 | Try A3 (active child of revoked family): `req -X POST "$API/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$A3\"}"` | HTTP 401, message `Invalid refresh token` (whole family revoked) |
| 6 | Try B1 (separate login family): `req -X POST "$API/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$B1\"}"` | HTTP 200; returns a valid new refresh token `B2` (`B2 != B1`) |

#### T24 — Concurrent refresh of the same token allows exactly one winner `[API]`

```bash
DANA_C=$(login_json tally.dana@example.com TallyPass123)
RACE=$(echo "$DANA_C" | jq -r .refreshToken)
curl -s -o /tmp/tally-refresh-a.json -w '%{http_code}' -X POST "$API/auth/refresh" \
  -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$RACE\"}" > /tmp/tally-refresh-a.code &
curl -s -o /tmp/tally-refresh-b.json -w '%{http_code}' -X POST "$API/auth/refresh" \
  -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$RACE\"}" > /tmp/tally-refresh-b.code &
wait
cat /tmp/tally-refresh-a.code /tmp/tally-refresh-b.code; echo
cat /tmp/tally-refresh-a.json /tmp/tally-refresh-b.json
```

**Expected:** the two status codes are **200** and **401** in some order; the 401 body has
message `Invalid refresh token`; only the 200 body contains a new `refreshToken`. Calling
`POST /auth/refresh` with that winning token returns 200 (the loser created no second
valid child; if the loser lands just after the winner commits, the replay grace window
prevents it from revoking the winning token's family).

#### T25 — Changing password revokes other sessions and issues a fresh family `[UI]` + `[API]`

Preparation: capture a second session refresh token for Dana (current password is still
`TallyPass123`):

```bash
DANA_OTHER=$(login_json tally.dana@example.com TallyPass123 | jq -r .refreshToken)
```

| Step | Expected |
|---|---|
| In the browser sign in as Dana, open **Settings** → **Change password**; enter Current password `TallyPass123`, New password `DanaNewPass123`, Confirm new password `DanaNewPass123`, click **Change password** | Status `Password changed.`; password form resets; current browser session stays signed in (tokens rotated in `tally-auth`) |
| `req -X POST "$API/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"$DANA_OTHER\"}"` | HTTP **401**, message `Invalid refresh token` (other device session revoked) |
| Login with old password `TallyPass123` | HTTP 401 `Invalid credentials` |
| Login with new password `DanaNewPass123` | HTTP 200; response has a new refresh token |
| `req -X POST "$API/auth/refresh" -H 'Content-Type: application/json' -d "{\"refreshToken\":\"<new token from last login>\"}"` | HTTP 200 (fresh family works) |
| In the browser, reload `/trips` | Still signed in; Dana's session works |

### P1.2F — D1, D2, D3 schema and runtime decisions

#### T26 — D1: append-only triggers and conditional `app_runtime` revoke `[DB]`

Run against the local Compose database:

```bash
# 1. Direct UPDATE/DELETE on Posting is rejected by the trigger
docker compose exec -T db psql -U tally -d tally -c \
  "UPDATE \"Posting\" SET amount = amount WHERE id = 'mt-posting-a';"
docker compose exec -T db psql -U tally -d tally -c \
  "DELETE FROM \"Posting\" WHERE id = 'mt-posting-a';"

# 2. Direct UPDATE/DELETE on BusinessEvent is rejected by the trigger
docker compose exec -T db psql -U tally -d tally -c \
  "UPDATE \"BusinessEvent\" SET notes = 'tampered' WHERE id = 'mt-event';"
docker compose exec -T db psql -U tally -d tally -c \
  "DELETE FROM \"BusinessEvent\" WHERE id = 'mt-event';"
```

**Expected for all four statements:** psql exits non-zero with
`ERROR: Immutability violation: Posting records are append-only and cannot be updated or deleted.`
(for the first two) or
`ERROR: Immutability violation: BusinessEvent records are append-only and cannot be updated or deleted.`
(for the last two). Rows are unchanged. These triggers apply to the owner connection too
(here `tally` is the owner).

Check the conditional revoke migration (`app_runtime` role path). Compose startup ran the
migration **without** an `app_runtime` role (no-op path) and succeeded. To prove the
role-present path in a rolled-back transaction:

```bash
# Confirm the role is currently absent (expected 0 rows)
docker compose exec -T db psql -U tally -d tally -c \
  "SELECT rolname FROM pg_roles WHERE rolname = 'app_runtime';"
```

Then run the migration inside a transaction that creates the role, grants
`UPDATE`/`DELETE`, runs the migration SQL and checks privileges before rolling everything
back:

```bash
{
  cat <<'SQL'
BEGIN;
CREATE ROLE app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Posting", "BusinessEvent" TO app_runtime;
SQL
  cat backend/prisma/migrations/20261216160000_conditional_revoke_append_only_privileges/migration.sql
  cat <<'SQL'
SELECT
  has_table_privilege('app_runtime', '"Posting"', 'SELECT') AS posting_select,
  has_table_privilege('app_runtime', '"Posting"', 'UPDATE') AS posting_update,
  has_table_privilege('app_runtime', '"Posting"', 'DELETE') AS posting_delete,
  has_table_privilege('app_runtime', '"BusinessEvent"', 'UPDATE') AS event_update,
  has_table_privilege('app_runtime', '"BusinessEvent"', 'DELETE') AS event_delete;
ROLLBACK;
SQL
} | docker compose exec -T db psql -U tally -d tally -v ON_ERROR_STOP=1
```

**Expected output row:** `posting_select = t`, `posting_update = f`,
`posting_delete = f`, `event_update = f`, `event_delete = f`. After `ROLLBACK`, re-check
`SELECT rolname FROM pg_roles WHERE rolname = 'app_runtime';` returns 0 rows (the role
was test-only). If the role already exists in your environment, instead run the migration
SQL again and verify `has_table_privilege` reports `false` for `UPDATE`/`DELETE` on both
tables and `true` for `SELECT`/`INSERT` (idempotent).

The migration automated test also covers both the role-absent and role-present paths; the
triggers remain the guaranteed enforcement including for owner/superuser connections.

#### T27 — D2: `BalanceSnapshot` table and rebuild endpoint are gone; balances still derive live `[DB]` + `[API]` + `[UI]`

| Step | Command / action | Expected |
|---|---|---|
| 1 | `docker compose exec -T db psql -U tally -d tally -c "SELECT to_regclass('public.\"BalanceSnapshot\"') AS balance_snapshot;"` | `balance_snapshot` is blank/NULL; `docker compose exec -T db psql -U tally -d tally -c '\dt'` shows no `BalanceSnapshot` table |
| 2 | `req -X POST "$API/trips/$MAIN_TRIP_ID/ledger/rebuild-snapshots" -H "Authorization: Bearer $ALICE_TOKEN" -H 'Content-Type: application/json'` | HTTP **404** (route removed; body mentions `Cannot POST /trips/.../ledger/rebuild-snapshots`) |
| 3 | `get_json "$ALICE_TOKEN" "/trips/$MAIN_TRIP_ID/ledger/balances" \| jq '{totalSum, balances: [.balances[] \| {userName, balance}]}'` | `totalSum: 0`; Alice `+200000`, Bob `-100000`, Charlie `-100000`, Evan `0` (live from postings) |
| 4 | `[UI]` Sign in as Alice, open `/trips/<MAIN_TRIP_ID>/balances` | **Member positions** shows Alice **Should receive** `+ Rs 2,000`, Bob **Owes** `− Rs 1,000`, Charlie **Owes** `− Rs 1,000`, Evan **Settled up** `Rs 0`; total chart is balanced |
| 5 | `[DEV]` `grep -Rn "BalanceSnapshot\|rebuild-snapshots\|rebuildBalanceSnapshots" backend/src frontend/src \|\| echo "no snapshot references"` | Prints `no snapshot references` |

#### T28 — D3: Node 24 runtime and Dockerfiles `[DEV]` + `[API]`

| Check | Command | Expected |
|---|---|---|
| Host runtime | `nvm use && node -v` | `v24.x` |
| `.nvmrc` | `cat .nvmrc` | `24` |
| Engine metadata | `jq -r '.engines.node' package.json` | `>=24` |
| Backend Dockerfile stages | `grep -n 'FROM node:' backend/Dockerfile` | `node:24-alpine` for both `builder` and `runner` |
| Frontend Dockerfile stage | `grep -n 'FROM node:' frontend/Dockerfile` | `node:24-alpine` for `builder` |
| CI/deploy Node | `grep -n 'node-version' .github/workflows/ci.yml .github/workflows/deploy.yml` | both `node-version: 24` |
| Compose API runtime | `docker compose exec backend node --version` | `v24.x` |
| Compose API health | `curl -s http://localhost:8080/api/health` | HTTP 200, `status: "ok"` |

### P1.3A — CSP at Vercel and nginx

#### T29 — CSP header is emitted on every SPA nginx location and matches Vercel config `[API/DEV]`

Run against the Compose stack (`http://localhost:8080`):

```bash
# Root HTML
curl -sI http://localhost:8080/ | grep -iE '^(HTTP/|content-security-policy:|cache-control:)'

# External theme script (served through the SPA fallback location)
curl -sI http://localhost:8080/theme-init.js | grep -iE '^(HTTP/|content-security-policy:|cache-control:)'

# Static file
curl -sI http://localhost:8080/favicon.svg | grep -iE '^(HTTP/|content-security-policy:|cache-control:)'

# Hashed build asset
ASSET=$(curl -s http://localhost:8080/ | grep -o '/assets/[^"]*\.js' | head -1)
echo "ASSET=$ASSET"
curl -sI "http://localhost:8080$ASSET" | grep -iE '^(HTTP/|content-security-policy:|cache-control:)'

# SPA deep-link fallback
curl -sI http://localhost:8080/trips/deep-link | grep -iE '^(HTTP/|content-security-policy:|cache-control:)'

# Compare Vercel policy with nginx policy (must be identical single-line policies)
jq -r '.headers[].headers[] | select(.key=="Content-Security-Policy") | .value' frontend/vercel.json
curl -sI http://localhost:8080/ | grep -i '^content-security-policy:' | cut -d' ' -f2- | tr -d '\r'
```

**Expected:**

- `/` and `/trips/deep-link`: HTTP 200; `cache-control: no-cache`;
  `content-security-policy:` exactly:
  `default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io https://*.ingest.eu.sentry.io; object-src 'none'; frame-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`
- `/theme-init.js`: HTTP 200 with the same CSP header.
- `/favicon.svg`: HTTP 200 with CSP header and `cache-control: public, max-age=86400`.
- Hashed `/assets/*.js`: HTTP 200 with CSP header and
  `cache-control: public, max-age=31536000, immutable`.
- Vercel config CSP value and nginx CSP value are identical single-line strings.
- `script-src` and `style-src` contain no `'unsafe-inline'` or `'unsafe-eval'`;
  `style-src-attr` contains `'unsafe-inline'`; `connect-src` includes Sentry ingest
  origins; hardening directives (`object-src 'none'`, `base-uri 'self'`,
  `form-action 'self'`, `frame-ancestors 'none'`) are present.

(API `/api/health` is proxied to the backend and keeps upstream headers only; no CSP is
expected on `/api/*` responses.)

#### T30 — SPA loads under CSP with the external theme script and no violations `[UI]`

Open `http://localhost:8080/` (Compose stack; **not** the Vite dev server) in a fresh
browser profile with DevTools open.

| Step | Expected |
|---|---|
| Load `/` and watch Console; open Elements → `<head>` / View Source | Redirects to `/login` (SPA); no `Content-Security-Policy` violation errors in Console; `<head>` has `<script src="/theme-init.js"></script>` before the module script; no inline theme script or inline event handlers |
| In Console run `localStorage.setItem('tally-theme','dark')`; reload the page | Page renders in **Night Teal** (dark) immediately with no light-theme flash; `document.documentElement.dataset.theme` is `"dark"`; no CSP violations |
| Run `localStorage.setItem('tally-theme','light')`; reload | Renders in **Paper & Copper** (light); `dataset.theme` is `"light"` |
| Check Network for `/theme-init.js` and main `/assets/*.js` | Both return 200; document response has the CSP header |
| Check `localStorage.getItem('tally-auth')` after signing in later | Auth tokens remain readable in JS; this is the documented accepted trade-off — CSP reduces XSS impact but does not replace `httpOnly` cookies |

#### T31 — CSP policy choices, smoke checks and `localStorage` trade-off are documented `[DEV]`

| Check | Command / file | Expected |
|---|---|---|
| Security doc | `SECURITY.md` → **Content Security Policy and browser token storage (P1.3A)** | Documents no inline scripts / external theme script, `style-src` vs `style-src-attr`, Sentry ingest wildcards, self-hosted assets, hardening directives, nginx `add_header` inheritance gotcha, and the `localStorage` token trade-off |
| Deployment doc | `docs/operations/DEPLOYMENT.md` → CSP smoke checks | Documents adjusting `connect-src` for custom Sentry endpoints and curl smoke checks for SPA HTML, `/theme-init.js`, hashed assets, and Vercel |
| Automated config check | `frontend/src/lib/csp.test.ts` | Asserts Vercel/nginx policies are identical and strict, inline theme script is removed, `/theme-init.js` loads before main entry, and CSP is repeated with preserved cache headers in all three SPA nginx locations |

### P1.3B — Ops verification

#### T32 — Production runtime config sets `NODE_ENV=production` `[DEV]` + `[API]`

| Check | Command | Expected |
|---|---|---|
| Compose backend env | `docker compose exec backend printenv NODE_ENV` | `production` |
| Compose backend port | `docker compose exec backend printenv PORT` | `3000` |
| Render blueprint | `grep -n -A2 'NODE_ENV' render.yaml` | `NODE_ENV` with value `production` for `tally-api` |
| Docker image default | `grep -n 'ENV NODE_ENV' backend/Dockerfile` | `ENV NODE_ENV=production` |
| Compose file | `grep -n 'NODE_ENV' docker-compose.yml` | backend service `NODE_ENV: production` |
| Health endpoints via SPA proxy | `curl -s http://localhost:8080/api/health` and `curl -s http://localhost:8080/api/health/ready` | Both HTTP 200 with `status: "ok"` (DB reachable for ready) |

#### T33 — Auth throttling is enforced in production `[API]`

Compose stack (`NODE_ENV=production`). Ensure no login attempts were made to the Compose
API in the last 60 seconds. Send six wrong-password login requests within one minute:

```bash
for i in 1 2 3 4 5 6; do
  echo "--- attempt $i"
  curl -s -w '\nHTTP %{http_code}\n' -X POST http://localhost:8080/api/auth/login \
    -H 'Content-Type: application/json' \
    -d '{"email":"nobody@example.com","password":"WrongPass123"}'
done
```

**Expected:**

- Attempts 1–5: HTTP **401**, body message `Invalid credentials`; responses include
  `X-RateLimit-Limit-auth: 5` and `X-RateLimit-Remaining-auth`.
- Attempt 6: HTTP **429**, body message `ThrottlerException: Too Many Requests`; response
  includes `Retry-After-auth`.
- This is the auth-only bucket for `POST /auth/login` (5/min per IP). Other auth routes have
  their own bucket, and refresh/logout use 20/min.
- After this case wait 60 seconds (or run `docker compose restart backend` to clear the
  in-memory counters) before any further Compose login attempts.

#### T34 — Auth throttling is skipped in development `[API]`

Dev stack (`NODE_ENV=development`, `http://localhost:3000`). Send six wrong-password login
requests within one minute (do not exceed 100 requests on the same route in a minute):

```bash
for i in 1 2 3 4 5 6; do
  echo "--- attempt $i"
  curl -s -w '\nHTTP %{http_code}\n' -X POST http://localhost:3000/auth/login \
    -H 'Content-Type: application/json' \
    -d '{"email":"nobody@example.com","password":"WrongPass123"}'
done
```

**Expected:** attempts 1–6 all return HTTP **401** (`Invalid credentials`) — no 429; the
auth-specific bucket is skipped in development. A single response header check shows
`X-RateLimit-Limit: 100` (global throttle) but **no** `X-RateLimit-Limit-auth` header:

```bash
curl -s -D - -o /dev/null -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"nobody@example.com","password":"WrongPass123"}'
```

#### T35 — Global throttling is active outside `test`, and health is skipped `[API]`

Dev stack. Wait 60 seconds since the last `GET /trips` request in this session, then send
101 requests to `/trips` with Alice's token within one minute:

```bash
for i in $(seq 1 101); do
  code=$(curl -s -o /dev/null -w '%{http_code}' "$API/trips" \
    -H "Authorization: Bearer $ALICE_TOKEN")
  if [ "$i" -ge 98 ]; then echo "$i:$code"; fi
done
curl -s -w '\nHTTP %{http_code}\n' "$API/trips" -H "Authorization: Bearer $ALICE_TOKEN"
```

**Expected:**

- With a fresh bucket: requests 1–100 return 200 (`98:200`, `99:200`, `100:200`); request
  101 returns **429** (if the bucket already had hits in the previous minute, the 429
  appears earlier — the limit is 100/min per route/IP).
- The next request body contains `ThrottlerException: Too Many Requests`.
- `curl -s -o /dev/null -w '%{http_code}' "$API/health"` still returns `200`
  (`/health` is decorated `@SkipThrottle()`).
- `NODE_ENV=test` skips the global throttler only in tests — verified by
  `backend/tests/throttling.e2e-spec.ts` and `backend/tests/ops-config.spec.ts`.
- Restart the dev backend or wait 60 s to clear counters before further API work.

#### T36 — Ops/security docs match rate-limit scope and D1 enforcement `[DEV]`

| Check | Files | Expected |
|---|---|---|
| Rate-limit scope | `docs/operations/DEPLOYMENT.md` → **Rate limiting and instance scope**; `SECURITY.md` → **Rate limiting and production configuration (P1.3B)** | Global limit 100/min disabled only in `test`; auth limit 5/min production-only for `AuthController` (20/min refresh/logout); `NODE_ENV=production` checked in Render/Dockerfile/compose; in-memory storage is **per instance** and horizontal scaling requires shared storage (e.g. Redis) |
| D1 enforcement accuracy | `docs/DECISIONS.md` → **D1**; `SECURITY.md` → **Append-only ledger enforcement (D1)**; `docs/operations/DEPLOYMENT.md` D1 operating check; `docs/operations/RELEASE_CHECKLIST.md` | Triggers are the guaranteed mechanism including owner/superuser connections; conditional `REVOKE` from `app_runtime` is defense in depth when the role exists; nothing claims migrations unconditionally revoke or that production Neon role/grant verification was performed; the `\du` / `\dp` check is documented as a manual operating step |

---

### Coverage map

| Phase 1 item | Cases |
|---|---|
| P1.1 recovery hardening + D6 enumeration | T1–T8 |
| P1.2A leave non-zero balance guard | T9–T12 |
| P1.2B archived read-only + drop `SETTLED` | T13–T15 |
| P1.2C refund integrity (service + DB) | T16–T19 |
| P1.2D adjustment amount semantics | T20–T21 |
| P1.2E refresh reuse detection + atomic rotation | T22–T25 |
| P1.2F-D1 conditional `REVOKE` | T26, T36 |
| P1.2F-D2 remove `BalanceSnapshot` | T27 |
| P1.2F-D3 Node 24 | T28, T32 |
| P1.3A CSP at Vercel and nginx | T29–T31 |
| P1.3B ops verification | T32–T36 |

---

## F. Report format

Send this table with one row per case. Add a screenshot or curl output for every **Fail**.

| Case | Result (Pass/Fail/Blocked) | What you saw (expected vs actual) | Evidence |
|---|---|---|---|
| T1 Unknown-email recovery | | | |
| T2 Existing-account questions | | | |
| T3 Wrong recovery answers inline | | | |
| T4 Recovery happy path / revoke sessions | | | |
| T5 Partial / duplicate / unknown / wrong answers | | | |
| T6 Reset token single-use / concurrency | | | |
| T7 Settings security questions | | | |
| T8 Add-member uniform failure | | | |
| T9 Leave non-zero blocked | | | |
| T10 DB trigger blocks non-zero leave | | | |
| T11 Leave at zero succeeds / totalSum 0 | | | |
| T12 Owner cannot leave | | | |
| T13 Archived trip all writes 409 | | | |
| T14 Archived badge / UI write toast | | | |
| T15 `SETTLED` removed | | | |
| T16 Refund allowed/disallowed sources | | | |
| T17 Refund caps | | | |
| T18 Refund cross-trip 404 | | | |
| T19 Raw SQL refund/posting DB guards | | | |
| T20 Adjustment derived amount | | | |
| T21 Adjustment validation / roles | | | |
| T22 Silent SPA refresh | | | |
| T23 Refresh replay family revocation | | | |
| T24 Concurrent refresh single winner | | | |
| T25 Change password revokes other sessions | | | |
| T26 D1 triggers / conditional revoke | | | |
| T27 D2 BalanceSnapshot removed | | | |
| T28 D3 Node 24 / Dockerfiles | | | |
| T29 CSP headers on nginx + Vercel match | | | |
| T30 SPA under CSP / external theme | | | |
| T31 CSP docs / smoke checks / trade-off | | | |
| T32 Production `NODE_ENV=production` | | | |
| T33 Production auth throttling 429 | | | |
| T34 Dev auth throttling skipped | | | |
| T35 Global throttling active / health skipped | | | |
| T36 Ops/security docs accurate | | | |

For each **Fail** also give:

- exact step number and screen/URL (or curl command);
- expected vs actual text, HTTP status, and error message;
- the relevant trip/event/member ID and account email;
- whether you tested the dev stack (`:5173`/`:3000`) or Compose stack (`:8080`);
- browser and operating system;
- time of failure (include the `requestId` from an API error response if present).

**Overall verdict:** Ready / Not ready for Phase 1 — with the three most important
problems first.

`Phase 1 manual verification: PASS / FAIL — commit <short-hash>, tested by <name>, date <YYYY-MM-DD>.`

---

## G. If something goes wrong

### Common responses in this build

| Situation | Status | Message shown / returned |
|---|---|---|
| Login with wrong password or unknown email | 401 | `Invalid credentials` |
| Recovery answers wrong/missing/duplicate/unknown | 401 | `Invalid email or security answers` |
| Forgot password unknown email | 200 | `{ "found": false, "questions": [] }` → UI `No account was found with this email` |
| Used, expired, or superseded reset token | 401 | `Invalid or expired reset token` |
| Add unknown email or already-active member | 409 | `User could not be added to this trip` (toast shows same text) |
| Leave with non-zero balance | 400 | `Cannot leave this trip with a non-zero balance. Settle your balance first.` |
| OWNER tries to leave | 400 | `The trip OWNER cannot leave. Transfer ownership or archive the trip first.` |
| Write to archived trip (all event/member writes) | 409 | `Trip is archived and read-only` |
| Refund of disallowed source type | 400 | `Refunds are only allowed for SHARED_EXPENSE or LOAN events` |
| Refund cumulative cap exceeded | 400 | `Cumulative refunds cannot exceed the original event amount (<originalMinor>)` |
| Single refund exceeds original event amount | 422 | `Refund amount cannot exceed original amount` |
| Refund source not in this trip / unknown | 404 | `Original business event <id> not found in this trip` |
| Adjustment with caller-supplied `amount` | 400 | Validation message mentions `amount` (non-whitelisted property) |
| Adjustment postings do not sum to zero | 422 | `Postings do not balance: sum is <sum> (expected 0)` |
| Wrong role / not a member | 403 | `Insufficient permissions. Required: <role>, your role: <role>` or `You are not a member of this trip` |
| Former member / non-member opens trip | 404 | `Trip not found` |
| Throttled (production auth or any global limit) | 429 | `ThrottlerException: Too Many Requests` — wait 60 s or restart the local backend |
| Removed snapshot endpoint | 404 | `Cannot POST /trips/<id>/ledger/rebuild-snapshots` |

### Signed-out / redirect behaviour

- Protected routes require a session; an expired/invalid access token triggers one silent
  refresh. If refresh fails, the app clears `tally-auth` and redirects to `/login`.
- Public recovery endpoints (`/auth/forgot-password`, `/auth/verify-answers`,
  `/auth/reset-password`) **do not** refresh or redirect on 401; errors stay inline on
  `/forgot-password` (T3).
- `/auth/login`, `/auth/register`, `/auth/refresh` failures also stay on the form/do not
  loop.
- Leaving a trip or losing membership makes that trip disappear from `GET /trips` and
  return `Trip not found`.

### Clear local state / reset everything (LOCAL ONLY)

```bash
# 1. Dev stack: stop `pnpm dev`, reset only the local dev database, re-migrate:
dropdb --if-exists tally_dev && createdb tally_dev
pnpm --filter backend exec prisma migrate deploy

# 2. Compose stack: wipe only the local Compose volume and rebuild:
docker compose down -v
docker compose up --build -d
# Re-run the B2 fixture if using [DB] cases.
```

Clear browser state with a fresh profile or delete localStorage keys `tally-auth` and
`tally-theme` for `http://localhost:5173` / `http://localhost:8080`.

If Compose auth throttling blocks you, wait 60 s or run
`docker compose restart backend` (in-memory counters reset). For the dev stack, restart
`pnpm dev` or wait 60 s. If a port is busy, stop the conflicting process; dev uses 3000
and 5173, Compose uses 8080 and 5433.

---

## H. Not defects

These are approved boundaries and accepted trade-offs. Do not report them as failures.

- **No UI for archive, leave trip, refund, or adjustment.** Phase 1 fixed the service/API
  and invariants; the buttons/forms are Phase 3 product work. Use the `[API]` cases above.
- **Archived trip buttons still open modals.** The write is rejected with `Trip is
  archived and read-only`; disabling controls is Phase 3 UI work.
- **Forgot-password reveals account existence and question text (D6).** Unknown email gets
  `No account was found with this email`; existing accounts get their real questions.
  Accepted trade-off to keep recovery usable.
- **Add member still proves account existence on success (D6).** Unknown and already-active
  fail with the same message; a valid add succeeds. Accepted because the route requires
  trip ADMIN+.
- **Tokens stay in `localStorage`.** CSP reduces XSS impact but does not replace
  `httpOnly` cookies; documented in `SECURITY.md`.
- **`style-src-attr 'unsafe-inline'` is intentional.** `style-src 'self'` blocks inline
  `<style>` and `<script>` stays strict; `style-src-attr` is needed for React inline
  `style` props and the theme script's `style.colorScheme`.
- **Sentry origins are static wildcards.** Custom/regional Sentry DSNs require updating
  `connect-src` in both `frontend/vercel.json` and `frontend/nginx/default.conf.template`
  (documented).
- **Vite dev server sends no CSP.** CSP is emitted by Vercel and nginx; test it on the
  Compose stack `:8080`.
- **Auth throttling is absent in development.** Production-only by design; global
  throttling is still active in development and skipped only in `test`.
- **Rate limits are per API instance (in-memory).** Horizontal scaling requires shared
  storage (e.g. Redis); documented limitation.
- **D1 production Neon role/grant check is manual.** This test plan verifies triggers and
  the migration's conditional role path locally. It does not prove production Neon grants;
  that remains the documented `\du`/`\dp` operating check.
- **No `app_runtime` role locally is normal.** The conditional migration no-ops and the
  triggers remain the guaranteed append-only mechanism.
- **Phase 2 documentation reconciliation is out of scope.** Historical planning docs and
  old migrations may still contain stale terms (`TripLedger`, `BalanceSnapshot`, Node 22,
  etc.); that sweep is not part of Phase 1 testing.
- **No seed script.** Accounts and trips are created via the app/API.

---

## I. Notes for the tester

- This is a **local development/Compose build**, not the hosted production site. Never run
  the SQL or delete/reset commands against a shared or production database.
- Use only the invented accounts/emails/trips above. Passwords are test-only.
- Keep the D2 terminal session open; `[API]` commands rely on exported variables in that
  shell.
- API amounts are **minor units** (`100000` = `Rs 1,000`); UI amount inputs are **major
  units** (`1000` = `Rs 1,000` displayed).
- Dates show as **Today**, **Yesterday**, or short dates in your local timezone.
- Answers are case-insensitive and trimmed when verifying recovery answers.
- Cases T16–T18 form one continuous Refund Lab sequence; do not reset between them. T23–T25
  use Dana's sessions in sequence.
- Waiting for rate-limit windows: restart the local backend or wait 60 s; do not report a
  429 during T33/T35 as a failure unless it occurs before the documented limit.
- If a page spins forever, wait 10 seconds, reload once, and capture the Network response
  before reporting it.
- The SQL in sections B/D/E and the psql checks are **local test fixtures/checks only**;
  never run them on production or shared data.
- Keep relevant trip/event/member IDs in the report when a case fails.
