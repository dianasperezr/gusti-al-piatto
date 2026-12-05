ALTER TABLE "SheetsConnection" ADD COLUMN "intervalMinutes" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "SheetsConnection" ADD COLUMN "nextRunAt" TIMESTAMP(3);
ALTER TABLE "SheetsConnection" ADD COLUMN "lastAttempt" TIMESTAMP(3);
ALTER TABLE "SheetsConnection" ADD CONSTRAINT "SheetsConnection_interval_allowed" CHECK ("intervalMinutes" IN (1, 15, 30, 60, 360, 720, 1440));
UPDATE "SheetsConnection" SET "nextRunAt" = NOW() WHERE enabled;
