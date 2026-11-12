-- One live link generation per (application, purpose) — structural.
-- Step 1: one-time dedupe of pre-existing stacked unclaimed rows (the
-- old behavior minted fresh links on every re-link without replacing
-- the old ones). Keep the NEWEST unclaimed generation per
-- (application_id, purpose); retire older duplicates as used — they are
-- exactly the stacked old-email links the invariant below forbids.
UPDATE "application_token" AS t
SET "used_at" = now()
WHERE "used_at" IS NULL
  AND EXISTS (
    SELECT 1
    FROM "application_token" AS newer
    WHERE newer."application_id" = t."application_id"
      AND newer."purpose" = t."purpose"
      AND newer."used_at" IS NULL
      AND (newer."created_at", newer."id") > (t."created_at", t."id")
  );

-- Step 2: the invariant itself. Partial unique index — only UNCLAIMED
-- rows participate, so the confirm flow's usedRows history (and the
-- rotation/decline supersede bookkeeping) never violates it.
CREATE UNIQUE INDEX "application_token_unclaimed_pair_uq" ON "application_token" USING btree ("application_id","purpose") WHERE used_at IS NULL;
