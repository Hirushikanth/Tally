-- ============================================================
-- Migration: Add v1.2 read-path indexes (WP2)
-- ============================================================
--
-- Additive only: adds supporting indexes for measured read access paths.
--   Member(userId, leftAt, tripId)          active memberships for findUserTrips
--   Member(tripId, leftAt, joinedAt, id)    active trip members sorted by join time
--   Trip(createdAt DESC, id DESC)           trip list newest-first with id tie-break
--   BusinessEvent(refundOfId)               refund totals and refund-integrity trigger lookups
--   Posting(createdAt DESC, id DESC)        trip ledger global newest-first join strategy
--
-- No existing index, column, table, trigger, or row is modified, dropped, or
-- backfilled. The five existing read-path indexes/constraints remain intact.
--
-- Standard CREATE INDEX is used here, matching 20261217090000_add_read_path_indexes:
-- Prisma `migrate deploy` wraps each migration in a transaction, so
-- CREATE INDEX CONCURRENTLY cannot run on the normal migrate path, and
-- concurrent builds are impossible there. Production tables are demo-scale and
-- these index builds are sub-second.
-- ============================================================

-- CreateIndex
CREATE INDEX "Member_userId_leftAt_tripId_idx" ON "Member"("userId", "leftAt", "tripId");

-- CreateIndex
CREATE INDEX "Member_tripId_leftAt_joinedAt_id_idx" ON "Member"("tripId", "leftAt", "joinedAt", "id");

-- CreateIndex
CREATE INDEX "Trip_createdAt_id_idx" ON "Trip"("createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "BusinessEvent_refundOfId_idx" ON "BusinessEvent"("refundOfId");

-- CreateIndex
CREATE INDEX "Posting_createdAt_id_idx" ON "Posting"("createdAt" DESC, "id" DESC);
