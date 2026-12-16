-- ============================================================
-- Migration: Add RefreshToken.familyId for reuse detection
-- ============================================================
--
-- Existing rows are grouped into families along their rotation chains
-- (predecessor.replacedByTokenId -> successor.id) and assigned the root
-- token's id as familyId. Orphan/cyclic rows that the recursive walk does
-- not reach fall back to their own id so no row is left NULL.
--
-- Audit query after backfill (should return 0):
--   SELECT COUNT(*) FROM "RefreshToken" WHERE "familyId" IS NULL;
--

ALTER TABLE "RefreshToken" ADD COLUMN "familyId" TEXT;

WITH RECURSIVE chains AS (
  SELECT t.id, t.id AS root_id
  FROM "RefreshToken" t
  WHERE NOT EXISTS (
    SELECT 1
    FROM "RefreshToken" predecessor
    WHERE predecessor."replacedByTokenId" = t.id
  )
  UNION
  SELECT successor.id, chains.root_id
  FROM chains
  JOIN "RefreshToken" current_token ON current_token.id = chains.id
  JOIN "RefreshToken" successor
    ON successor.id = current_token."replacedByTokenId"
)
UPDATE "RefreshToken" token
SET "familyId" = chains.root_id
FROM chains
WHERE token.id = chains.id;

UPDATE "RefreshToken"
SET "familyId" = "id"
WHERE "familyId" IS NULL;

ALTER TABLE "RefreshToken" ALTER COLUMN "familyId" SET NOT NULL;

CREATE INDEX "RefreshToken_familyId_idx" ON "RefreshToken"("familyId");
