# Tally live multi-user simulation (v1.1.1 input)

- **Date:** 2026-12-18 (UTC)
- **App:** https://tally-spa.vercel.app
- **Run ID:** 20261218-0730
- **Method:** 8 dedicated sub-agents (one per simulated user), headless Chromium, real production UI only. No app code was changed.
- **Status of findings:** documented for v1.1.1 — not fixed yet.

This folder preserves the run report that feeds the
[v1.1.1 scope and backlog](../../../planning/V1.1.1_SCOPE.md). The original
scripts, per-user screenshots, reports (`phase*.json`), and browser state live
outside the repo under
`/private/var/folders/68/ts25dd2s4ml3c9y0kh6gnwbh0000gn/T/opencode/tally-live-sim/`
and may be ephemeral.

## Teams and accounts

| User | Name | Role | Team |
|---|---|---|---|
| a1 | Hiru Perera | OWNER | Team A — Coconut Coast Crew - Galle (live sim), LKR |
| a2 | Nimal Fernando | ADMIN | Team A |
| a3 | Kasun Silva | MEMBER | Team A |
| a4 | Amaya Jayasinghe | MEMBER | Team A |
| a5 | Tharindu Bandara | MEMBER (left at zero, then re-added) | Team A |
| b1 | Sahan Wickramasinghe | OWNER | Team B — Misty Hills Escape - Ella (live sim), USD |
| b2 | Dinithi Rathnayake | MEMBER | Team B |
| b3 | Ravi Kumar | VIEWER | Team B |

Emails follow `tally.sim.20261218-0730.<user>@example.com`.

Trip IDs:
- Team A: `cmxsoctwc001ldg1ptv64sz9w`
- Team B: `cmxsocpxs001hdg1pxqmqo0ef`

Both trips are archived read-only at the end of the run.

## Result

No critical or high-severity functional/accounting bugs found. All balances,
totals, ledger running balances, caps, permissions, isolation, leave/rejoin, and
archive guards matched expectations.

### Team A flow verified (13 events, 5 actual shared expenses, LKR 1,03,000 total spend)

1. Created trip (LKR), added A2 ADMIN; A2 added A3/A4/A5 as MEMBER. Duplicate and unknown member adds rejected with 409.
2. A1: villa expense 50,000, EQUAL 5 ways, sole payer.
3. A3: lunch expense 8,000, EQUAL 5 ways.
4. A2: activities expense 15,000, multi-payer (A2 10,000 + A4 5,000), PERCENTAGE (30/20/20/20/10).
5. A4: dinner 12,500, EXACT amounts (3,000/2,000/2,500/2,000/3,000).
6. A5: surf expense 20,000, SHARES (1/2/2/1/2).
7. A1: loan 5,000 to A3 (spending unchanged).
8. A3: repayment 2,000 to A1 (spending unchanged).
9. A4: partial refund 2,500 on the dinner; single-refund cap and cumulative cap blocked in UI; spend reduced to 1,03,000.
10. A2: admin adjustment (+500 A1, +500 A4, -1,000 A2); spending unchanged.
11. A5: settled own 500 via Settle up; balance reached 0; left trip; direct URL denied; A2 re-added A5 as MEMBER; A5's ledger history survived and reconciled to 0.
12. A4 (3,200), A2 (12,200), A3 (16,600) settled in turn via Settle up; "Everyone is square"; all 5 balances 0; net 0.
13. A1 archived; archived banner shown, all write controls removed; direct API archived write returned 409 `Trip is archived and read-only`; totals unchanged.

Final split: Stay 50,000; Activities 35,000; Food 18,000; total 1,03,000 LKR.

### Team B flow verified (4 events, 2 actual shared expenses, USD 150.00 total spend)

1. B1 created USD trip, added B2 MEMBER and B3 VIEWER. Viewer saw no write actions (only Leave trip before archive) and settle-up had no Record payment button.
2. B1: Ella guide/tuk-tuk USD 120 EQUAL 3 ways.
3. B2: snacks USD 30 EQUAL 3 ways; total USD 150.00.
4. B2 attempted Leave trip while owing USD 20 -> warning shown and Leave disabled.
5. B2 recorded her USD 20 settlement; dark theme toggled and persisted after reload.
6. B1 recorded Ravi's USD 50 settlement; "Everyone is square"; all balances USD 0.00; ledger running balances ended at 0.
7. B1 archived; read-only verified by B2 (member) and B3 (viewer); direct API archived write returned 409.

### Isolated checks passed

- Cross-team URL access denied with generic "We could not load this trip." and no data leak (B2/B3 vs Team A; A3/A4/A5 vs Team B).
- Owner/admin/member/viewer menus matched role permissions.
- Archived read-only verified across owner, admin, member and viewer accounts (no write controls in any tab; data/ledger still readable).
- Final API read-only check: all balances 0 and totalSum 0 on both trips; suggestions 0; Team A summary 10,300,000 minor units with Stay 5,000,000 / Activities 3,500,000 / Food 1,800,000; Team B 1,500,000 with Transport 1,200,000 / Food 300,000.

## Issues / minor observations

1. **"Expenses" counts include non-expense events (low, misleading data label).**
   - Team A Expenses header/sidebar/card shows "13 expenses" though only 5 are shared expenses (4 settlements, 1 loan, 1 repayment, 1 refund, 1 adjustment included).
   - Team B shows "4 expenses" though only 2 are shared expenses (2 settlements included).
   - Affects Expenses page subtitle, sidebar trip chip (`N exp`), trip list card meta.
2. **Settlement success toast is delayed / easy to miss (low UX).**
   - On Settle up, toast appears only after background refresh, observed ~2.85–3.1s after click. A4 and A2 saw it; A5's run did not observe it before reloading, although the settlement itself succeeded. The toast text is `Recorded settlement of Rs 3,200` (no `.00`).
3. **Generic add-member error (low UX).**
   - Duplicate email and unknown account both return 409 with the same toast: `User could not be added to this trip` — admin cannot distinguish "already a member" from "no such account".
4. **Read-only / viewer empty-state copy can invite impossible actions (low UX/copy).**
   - Expenses page empty state for a VIEWER says "Add your first expense…", though no Add button exists.
   - Settle up empty state on an archived trip still says "Add an expense and the transfers will appear here."
5. **Inconsistent denied-trip API status codes (low consistency).**
   - Same denied trip returns 404 for `GET /trips/:id` but 403 for `/summary`, `/ledger/balances` and related read paths; UI handles it safely and leaks no data.
6. **LKR decimal/grouping display consistency (cosmetic).**
   - LKR uses South-Asian grouping (`Rs 1,03,000`) and omits `.00` for whole amounts (`Rs 900`, `Rs 12,500` in validation errors), while USD shows `USD 150.00`. Numerically always correct.
7. **Adjust balances input clipping (cosmetic).**
   - In a narrow field, `-1000` was slightly clipped at the right edge though accepted correctly.
8. **Transient loading placeholders (cosmetic).**
   - Dashboard and expense header briefly show zeros/skeletons while summary/activity requests resolve (~1–3s on live stack).

No issue found with accounting invariants, permissions, leave/rejoin, archive guards, or balance calculations.

## Test data footprint

Created eight real test accounts (`tally.sim.20261218-0730.<id>@example.com`)
and two trips, both left **archived and read-only**:

- Team A trip: `cmxsoctwc001ldg1ptv64sz9w`
- Team B trip: `cmxsocpxs001hdg1pxqmqo0ef`
