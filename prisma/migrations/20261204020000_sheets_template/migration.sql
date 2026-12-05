ALTER TABLE "SheetsConnection" ADD COLUMN "structure" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "SheetsConnection" ADD COLUMN "scan" JSONB NOT NULL DEFAULT '{}';
