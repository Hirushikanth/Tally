-- ============================================================
-- Migration: Add read-path indexes for deterministic ordering (W4)
-- ============================================================
--
-- Covers newest-first trip event listings and member ledgers:
--   BusinessEvent(tripId, createdAt DESC, id DESC)
--   Posting(memberId, createdAt DESC, id DESC)
--
-- Posting(memberId) is a leftmost-prefix duplicate of the new composite
-- index, so it is dropped. BusinessEvent(tripId, type) and
-- Posting(businessEventId) remain for their existing read paths.
--
-- Standard CREATE INDEX is used here; the tables are small at this stage.
-- For production on a large database, create these indexes concurrently.
-- ============================================================

-- DropIndex
DROP INDEX "Posting_memberId_idx";

-- CreateIndex
CREATE INDEX "BusinessEvent_tripId_createdAt_id_idx" ON "BusinessEvent"("tripId", "createdAt" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "Posting_memberId_createdAt_id_idx" ON "Posting"("memberId", "createdAt" DESC, "id" DESC);
