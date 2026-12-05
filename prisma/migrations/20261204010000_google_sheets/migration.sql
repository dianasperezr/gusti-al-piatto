ALTER TABLE "Content" ADD COLUMN "sheetCode" INTEGER;
CREATE UNIQUE INDEX "Content_sheetCode_key" ON "Content"("sheetCode");
ALTER TABLE "Content" ADD CONSTRAINT "Content_sheetCode_range" CHECK (("sheetCode" BETWEEN 1 AND 999 AND kind = 'PRODUCT') OR "sheetCode" IS NULL);
CREATE TABLE "CatalogCode" (code INTEGER PRIMARY KEY, "contentId" TEXT NOT NULL);
CREATE FUNCTION gusti_catalog_code() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id TEXT;
BEGIN
  IF NEW.kind <> 'PRODUCT' THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(672555);
  IF NEW."sheetCode" IS NULL THEN
    SELECT n INTO NEW."sheetCode" FROM generate_series(1,999) n
    WHERE NOT EXISTS (SELECT 1 FROM "CatalogCode" WHERE code=n) ORDER BY n LIMIT 1;
    IF NEW."sheetCode" IS NULL THEN RAISE EXCEPTION 'Se agotaron los identificadores 001–999'; END IF;
  END IF;
  SELECT "contentId" INTO owner_id FROM "CatalogCode" WHERE code=NEW."sheetCode";
  IF owner_id IS NOT NULL AND owner_id <> NEW.id THEN RAISE EXCEPTION 'Identificador reservado para otro platillo'; END IF;
  INSERT INTO "CatalogCode" VALUES (NEW."sheetCode", NEW.id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER gusti_catalog_code BEFORE INSERT OR UPDATE OF "sheetCode" ON "Content" FOR EACH ROW EXECUTE FUNCTION gusti_catalog_code();
UPDATE "Content" SET "sheetCode"=NULL WHERE kind='PRODUCT';
CREATE TABLE "SheetsConnection" (
 id TEXT PRIMARY KEY DEFAULT 'main', spreadsheet TEXT NOT NULL, title TEXT NOT NULL,
 email TEXT NOT NULL, credentials TEXT NOT NULL, enabled BOOLEAN NOT NULL DEFAULT false,
 bindings JSONB NOT NULL DEFAULT '[]', baseline JSONB NOT NULL DEFAULT '{}', pending JSONB NOT NULL DEFAULT '{}',
 "lastRun" TIMESTAMP(3), message TEXT NOT NULL DEFAULT '', "updatedAt" TIMESTAMP(3) NOT NULL
);
