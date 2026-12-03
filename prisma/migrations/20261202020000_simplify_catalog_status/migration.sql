BEGIN;

-- Remove only the retired presentation flags; keep publication/activation and all
-- product data, relationships, archived records, assets and order history.
ALTER TABLE "Content" DROP COLUMN "featured";
ALTER TABLE "dishes" DROP COLUMN "is_featured";
DROP INDEX "bundles_is_published_is_active_is_featured_idx";
ALTER TABLE "bundles" DROP COLUMN "is_featured";
CREATE INDEX "bundles_is_published_is_active_idx" ON "bundles"("is_published", "is_active");

-- Highlighting becomes normal presentation without changing schedule windows,
-- targets, priority, availability or the other behavior of the rule.
UPDATE "Content" SET "options" = jsonb_set("options", '{inside}', '"normal"')
WHERE "kind" = 'HOURS' AND "options"->>'inside' = 'featured';
UPDATE "Content" SET "options" = jsonb_set("options", '{outside}', '"normal"')
WHERE "kind" = 'HOURS' AND "options"->>'outside' = 'featured';
UPDATE "Content" SET "options" = "options" - 'banner'
WHERE "kind" = 'PROMOTION' AND "options" ? 'banner';

-- Preserve the sections, their text/media and their order in both saved layouts.
-- Former featured sections now display the catalog using their existing filters.
UPDATE "IntegrationState" AS state
SET "value" = jsonb_set(state."value", '{sections}', (
  SELECT jsonb_agg(CASE WHEN section->>'type' = 'featured'
    THEN jsonb_set(section, '{type}', '"catalog"') ELSE section END ORDER BY ordinal)
  FROM jsonb_array_elements(state."value"->'sections') WITH ORDINALITY AS entries(section, ordinal)
))
WHERE state."key" IN ('visual:draft', 'visual:published')
  AND jsonb_typeof(state."value"->'sections') = 'array'
  AND state."value"->'sections' @> '[{"type":"featured"}]';

COMMIT;
