# Manual Test Plan — Tally Phase 4 (Frontend Finish)

**Build under test:** branch `feat/phase4-frontend-finish` (based on `Dev` at
`5db76a2`).
**Audience:** the maintainer (screen-reader, real iOS, real-phone cases) and
the agent (automated browser/axe/keyboard/theme/responsive evidence).
**Purpose:** verify the Paper & Copper / Night Teal design system and
accessibility behaviour across both themes, supported widths, reduced motion,
and keyboard/screen-reader flows before locking the UI with regression tests.
**Environment:** local development only (`http://localhost:5173` +
`http://localhost:3000`, local `tally_dev` PostgreSQL). Never run these steps
against a shared, staging, or production database.

Run every visual case in **Paper & Copper (light)** and **Night Teal (dark)**.
Record browser/OS/viewport per result in
[MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md).

---

## A. What you need

| Tool | Version | Check |
|---|---|---|
| git | 2.40+ | `git --version` |
| Node.js | **24** (`.nvmrc`) | `nvm use && node -v` |
| pnpm | 10 | `pnpm -v` |
| PostgreSQL 16 | local server | `pg_isready` |
| curl + jq | any current version | `curl --version && jq --version` |
| Browser | current Chrome/Firefox/Safari | normal profile is fine |
| Screen reader | VoiceOver (macOS/iOS) or NVDA + Firefox | maintainer-run cases only |
| Axe | `@axe-core/cli` or axe DevTools extension | real-browser contrast coverage |

> **Node 24 is required for automated gates.** Node 25 overrides jsdom's
> `localStorage` and fails 106/271 tests with `storage.setItem is not a
> function`; this is an environment issue, not an app regression.

---

## B. Start the system and seed data

Run from the repository root.

### B1. Start the local stack

```bash
git switch feat/phase4-frontend-finish
nvm use
pnpm install --frozen-lockfile

# backend/.env already exists for the local user; if not:
# cp backend/.env.example backend/.env

pnpm --filter backend exec prisma migrate status
pnpm dev
```

Expected: backend `http://localhost:3000/health` returns 200; Vite serves
`http://localhost:5173`.

### B2. Test accounts

The local Phase 3 accounts are reused (all passwords `TallyPass123`):

| Name | Email | Role in seed trip | Security questions |
|---|---|---|---|
| Alice Owner | `tally.alice@example.com` | OWNER | In which city were you born? / `Kandy`; first pet? / `Fluffy` |
| Bob Member | `tally.bob@example.com` | MEMBER | first pet? / `Rex`; elementary school? / `Hill School` |
| Charlie Viewer | `tally.charlie@example.com` | VIEWER | first car? / `Toyota Corolla`; favourite movie? / `Inception` |
| Dana Admin | `tally.dana@example.com` | ADMIN | favourite movie? / `Interstellar`; city of birth? / `Galle` |

### B3. Seed the Phase 4 audit trips

Run against the local dev stack after the backend is healthy. The script is
also stored here so it can be re-run after a database reset; it creates two
new trips (`Phase 4 Audit` and `Phase 4 Archived`) rather than modifying the
existing Phase 3 lab data.

```bash
cat > /tmp/seed-phase4.sh <<'SH'
set -euo pipefail
API=http://localhost:3000
login() { curl -s -X POST "$API/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"TallyPass123\"}"; }
post() { curl -s -X POST "$API$2" -H "Authorization: Bearer $1" -H 'Content-Type: application/json' -d "$3"; }
get() { curl -s "$API$2" -H "Authorization: Bearer $1"; }

ALICE=$(login tally.alice@example.com | jq -r .accessToken)
BOB=$(login tally.bob@example.com | jq -r .accessToken)
test -n "$ALICE" -a "$ALICE" != null

# Main audit trip
T=$(post "$ALICE" /trips '{"name":"Phase 4 Audit","description":"Phase 4 manual accessibility seed","currency":"LKR"}')
TID=$(echo "$T" | jq -r .id)
ALICE_M=$(echo "$T" | jq -r '.members[0].id')
BOB_M=$(post "$ALICE" "/trips/$TID/members" '{"email":"tally.bob@example.com","role":"MEMBER"}' | jq -r .id)
CHARLIE_M=$(post "$ALICE" "/trips/$TID/members" '{"email":"tally.charlie@example.com","role":"VIEWER"}' | jq -r .id)
DANA_M=$(post "$ALICE" "/trips/$TID/members" '{"email":"tally.dana@example.com","role":"ADMIN"}' | jq -r .id)

# Shared expense: Rs 4,000 paid by Alice, equal split 4 ways
EXP=$(post "$ALICE" "/trips/$TID/events/shared-expense" "{\"amount\":400000,\"payers\":[{\"memberId\":\"$ALICE_M\",\"amountPaid\":400000}],\"split\":{\"method\":\"EQUAL\",\"participantIds\":[\"$ALICE_M\",\"$BOB_M\",\"$CHARLIE_M\",\"$DANA_M\"]},\"category\":\"Stay\",\"notes\":\"Phase 4 hotel\"}")
EXPID=$(echo "$EXP" | jq -r .id)

# Loan: Rs 1,500 from Alice to Bob
post "$ALICE" "/trips/$TID/events/loan" "{\"lenderMemberId\":\"$ALICE_M\",\"borrowerMemberId\":\"$BOB_M\",\"amount\":150000,\"notes\":\"Phase 4 fuel loan\"}" >/dev/null

# Settlement: Bob pays Alice Rs 1,000
post "$ALICE" "/trips/$TID/events/cash-movement" "{\"cashPayerMemberId\":\"$BOB_M\",\"cashReceiverMemberId\":\"$ALICE_M\",\"amount\":100000,\"type\":\"SETTLEMENT\",\"notes\":\"Phase 4 bank transfer\"}" >/dev/null

# Refund: Rs 400 refunded from the hotel expense
post "$ALICE" "/trips/$TID/events/refund" "{\"refundOfId\":\"$EXPID\",\"refundAmount\":40000,\"category\":\"Stay\",\"notes\":\"Phase 4 partial refund\"}" >/dev/null

# Adjustment: Rs 50 allocation from Alice to Charlie
post "$ALICE" "/trips/$TID/events/adjustment" "{\"postings\":[{\"memberId\":\"$ALICE_M\",\"amount\":-5000},{\"memberId\":\"$CHARLIE_M\",\"amount\":5000}],\"notes\":\"Phase 4 rounding correction\"}" >/dev/null

# Archived trip: Alice OWNER + Bob MEMBER, Rs 1,000 expense split equally, then archive
A=$(post "$ALICE" /trips '{"name":"Phase 4 Archived","description":"Phase 4 archived read-only seed","currency":"LKR"}')
AID=$(echo "$A" | jq -r .id)
A_ALICE_M=$(echo "$A" | jq -r '.members[0].id')
A_BOB_M=$(post "$ALICE" "/trips/$AID/members" '{"email":"tally.bob@example.com","role":"MEMBER"}' | jq -r .id)
post "$ALICE" "/trips/$AID/events/shared-expense" "{\"amount\":100000,\"payers\":[{\"memberId\":\"$A_ALICE_M\",\"amountPaid\":100000}],\"split\":{\"method\":\"EQUAL\",\"participantIds\":[\"$A_ALICE_M\",\"$A_BOB_M\"]},\"category\":\"Food\",\"notes\":\"Phase 4 archived dinner\"}" >/dev/null
post "$ALICE" "/trips/$AID/archive" '{}' >/dev/null

echo "MAIN_TRIP_ID=$TID"
echo "ARCHIVED_TRIP_ID=$AID"
echo "EXPENSE_ID=$EXPID"
SH
bash /tmp/seed-phase4.sh
```

Expected seed content:

| Fixture | Expected |
|---|---|
| `Phase 4 Audit` | 4 members: Alice OWNER (+3150.00), Bob MEMBER (-1400.00), Charlie VIEWER (-850.00), Dana ADMIN (-900.00); balances sum to 0 |
| Events in `Phase 4 Audit` | `SHARED_EXPENSE` (hotel), `LOAN` (fuel), `SETTLEMENT` (bank transfer), `REFUND` (partial refund), `ADJUSTMENT` (rounding correction) |
| `Phase 4 Archived` | status ARCHIVED; 2 members; one shared expense; read-only banner; no write actions |

If the seed is run twice, duplicate trips are created; reset the local
database first (`dropdb --if-exists tally_dev && createdb tally_dev`, re-run
migrations, re-register accounts) or reuse the existing seeded trips and skip
B3.

---

## C. Test cases

Legend: `[AUTO]` — agent executes with browser automation/devtools;
`[MAINTAINER]` — requires the maintainer's screen reader, real phone, or iOS
device. Both themes apply unless noted.

### C.1 Keyboard

| ID | Case | Expected | Result |
|---|---|---|---|
| KB-01 | Load `/trips`, press Tab once | "Skip to content" appears; Enter moves focus to main content (F-07) | |
| KB-02 | Tab through sidebar/bottom nav, both themes | Logical order; focus ring visible (2 px teal) on every control | |
| KB-03 | Open **Add expense** with Enter | Focus enters dialog; Tab/Shift+Tab wrap inside; Escape closes; focus returns to the trigger | |
| KB-04 | Repeat KB-03 for Loan, Record payment, Add member, New trip, Adjust balances, Archive, Leave | Same behaviour for each | |
| KB-05 | Event details → **Refund** → close refund dialog | Focus lands somewhere sensible (originating row), not `<body>` (F-06) | |
| KB-06 | Mobile width: open **More** sheet | Focus on Close; trap; Escape closes and restores focus to More; body scroll locked | |
| KB-07 | Split-method tabs, payer toggles, participant chips, ledger member chips | Operable with Space/Enter; `aria-pressed` state announced | |
| KB-08 | Submit invalid forms (login, register, add expense, adjust) | Errors visible and announced (`role="alert"`); focus moves to first invalid field | |
| KB-09 | Password show/hide button | Reachable, named, state announced | |
| KB-10 | Trigger a success and an error toast | Announced; error remains long enough to read; pausable (F-04) | |
| KB-11 | Navigate between routes with keyboard | Focus/announcement reflects the new page (F-07) | |
| KB-12 | Overlay interactions: press inside a text field, drag-select, release on the overlay | Dialog does not close unexpectedly (F-05) | |

### C.2 Screen reader (maintainer-run sample flows)

| ID | Case | Expected | Result |
|---|---|---|---|
| SR-01 | Dashboard figures and Balance chart | Each member read as "X is owed Rs N / owes Rs N / is square"; decorative bars/amounts not duplicated | |
| SR-02 | Open each dialog | Role and accessible name announced; background not reachable (or announced as inert) | |
| SR-03 | Expenses list | Each row announces "View details for …"; type/category/date readable | |
| SR-04 | Archived trip | Read-only banner announced; write controls absent | |
| SR-05 | Settle up cards | "X pays Y" region name; amount and action clear | |

### C.3 Visual, responsive, and preference checks

| ID | Case | Expected | Result |
|---|---|---|---|
| VC-01 | Measure contrast pairs (Appendix B of the Phase 4 plan) with real values | ≥ 4.5:1 body text, ≥ 3:1 large text/UI components, both themes | |
| VC-02 | Browser zoom 200 % and 400 % (≈ 320 CSS px) | No loss of content/function; no horizontal page scroll | |
| VC-03 | Text spacing override (WCAG 1.4.12 bookmarklet) | No clipping/overlap | |
| VC-04 | Widths 360 / 390 / 768 / 820 / 1024 / 1440 on all pages | No overflow; action bars readable; cards align; modal bottom-sheet under 560 px | |
| VC-05 | OS **Reduce motion** on | No entrance/exit animation; chart bars and amounts visible | |
| VC-06 | First visit with OS dark vs light, cleared storage | Correct theme with no flash (`theme-init.js`); explicit choice persists | |
| VC-07 | Touch targets on a real phone (`[MAINTAINER]`) | All controls ≥ 44 px; no accidental taps in the bottom nav | |
| VC-08 | Landscape phone | Modals scroll internally; bottom nav/toast respect safe areas (F-09) | |
| VC-09 | iOS Safari real device (`[MAINTAINER]`) | Glass blur, `100dvh`, keyboard overlay in modals, safe-area insets | |
| VC-10 | Long names (≥ 30 chars) in trips, members, settle cards, chart | Wrap or truncate gracefully without breaking layout | |
| VC-11 | Branding check | Favicon, tab title, theme-color bar match Paper & Copper / Night Teal (F-01) | |
| VC-12 | Windows forced-colors (quick look, optional) | Controls still distinguishable | |

---

## D. Recording results

Send the report table in [MANUAL_TEST_REPORT.md](MANUAL_TEST_REPORT.md) back
to the agent. A **Fail** needs the exact step, expected vs actual, and a
screenshot or console/axe output. Do not overwrite historical results; append
a re-test section with the date and build.
