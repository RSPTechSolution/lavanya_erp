-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Device" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "serial" TEXT NOT NULL,
    "name" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "lastSeen" DATETIME,
    "unmappedPins" TEXT NOT NULL DEFAULT ''
);
INSERT INTO "new_Device" ("enabled", "id", "lastSeen", "name", "serial") SELECT "enabled", "id", "lastSeen", "name", "serial" FROM "Device";
DROP TABLE "Device";
ALTER TABLE "new_Device" RENAME TO "Device";
CREATE UNIQUE INDEX "Device_serial_key" ON "Device"("serial");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
