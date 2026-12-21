-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Shift" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL,
    "start" TEXT NOT NULL,
    "end" TEXT NOT NULL,
    "fullDayHours" REAL NOT NULL DEFAULT 8,
    "halfDayHours" REAL NOT NULL DEFAULT 4,
    "graceMinutes" INTEGER NOT NULL DEFAULT 15,
    "otAllowed" BOOLEAN NOT NULL DEFAULT false,
    "otAfterHours" REAL NOT NULL DEFAULT 8,
    "breakMinutes" INTEGER NOT NULL DEFAULT 30
);
INSERT INTO "new_Shift" ("end", "fullDayHours", "graceMinutes", "halfDayHours", "id", "name", "otAfterHours", "otAllowed", "start") SELECT "end", "fullDayHours", "graceMinutes", "halfDayHours", "id", "name", "otAfterHours", "otAllowed", "start" FROM "Shift";
DROP TABLE "Shift";
ALTER TABLE "new_Shift" RENAME TO "Shift";
CREATE UNIQUE INDEX "Shift_name_key" ON "Shift"("name");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
