-- CreateTable
CREATE TABLE "DeviceLog" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "serial" TEXT NOT NULL,
    "pin" TEXT NOT NULL,
    "timestamp" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT '',
    "verify" TEXT NOT NULL DEFAULT '',
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" DATETIME,
    "employeeId" INTEGER
);

-- CreateTable
CREATE TABLE "DeviceUser" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "serial" TEXT NOT NULL,
    "pin" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "DeviceCommand" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "serial" TEXT NOT NULL,
    "command" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "result" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" DATETIME,
    "doneAt" DATETIME
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Device" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "serial" TEXT NOT NULL,
    "name" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "lastSeen" DATETIME,
    "unmappedPins" TEXT NOT NULL DEFAULT '',
    "attlogStamp" TEXT NOT NULL DEFAULT 'None',
    "operlogStamp" TEXT NOT NULL DEFAULT 'None',
    "info" TEXT NOT NULL DEFAULT '',
    "lastPunchAt" DATETIME,
    "clockOffset" INTEGER
);
INSERT INTO "new_Device" ("enabled", "id", "lastSeen", "name", "serial", "unmappedPins") SELECT "enabled", "id", "lastSeen", "name", "serial", "unmappedPins" FROM "Device";
DROP TABLE "Device";
ALTER TABLE "new_Device" RENAME TO "Device";
CREATE UNIQUE INDEX "Device_serial_key" ON "Device"("serial");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "DeviceLog_processedAt_idx" ON "DeviceLog"("processedAt");

-- CreateIndex
CREATE INDEX "DeviceLog_pin_idx" ON "DeviceLog"("pin");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceLog_serial_pin_timestamp_key" ON "DeviceLog"("serial", "pin", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceUser_serial_pin_key" ON "DeviceUser"("serial", "pin");

-- CreateIndex
CREATE INDEX "DeviceCommand_serial_status_idx" ON "DeviceCommand"("serial", "status");
