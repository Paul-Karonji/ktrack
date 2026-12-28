-- Official stations are identified by their IEBC code, because many schools
-- share a name. Stations added by hand have no code, so their names stay unique.
ALTER TABLE "PollingStation" ADD COLUMN "code" TEXT, ADD COLUMN "constituency" TEXT, ADD COLUMN "source" TEXT;
ALTER TABLE "PollingStation" ADD CONSTRAINT "PollingStation_code_format" CHECK ("code" ~ '^[0-9]{15}$');

DROP INDEX "PollingStation_name_key";
CREATE UNIQUE INDEX "PollingStation_code_key" ON "PollingStation"("code");
CREATE UNIQUE INDEX "PollingStation_manual_name" ON "PollingStation"("name") WHERE "code" IS NULL;
