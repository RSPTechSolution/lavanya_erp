-- CreateTable
CREATE TABLE "LeaveType" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "code" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameHi" TEXT,
    "namePa" TEXT,
    "quota" INTEGER NOT NULL DEFAULT 0,
    "carryMax" INTEGER NOT NULL DEFAULT 0,
    "sort" INTEGER NOT NULL DEFAULT 0
);

-- CreateTable
CREATE TABLE "LeaveAdjustment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "side" TEXT NOT NULL,
    "employeeId" INTEGER,
    "hrEmployeeId" INTEGER,
    "leaveTypeId" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "days" REAL NOT NULL,
    "reason" TEXT NOT NULL,
    "userId" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeaveAdjustment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LeaveAdjustment_hrEmployeeId_fkey" FOREIGN KEY ("hrEmployeeId") REFERENCES "HrEmployee" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LeaveAdjustment_leaveTypeId_fkey" FOREIGN KEY ("leaveTypeId") REFERENCES "LeaveType" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AttendanceDay" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "employeeId" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "inTime" DATETIME,
    "outTime" DATETIME,
    "workedMinutes" INTEGER NOT NULL DEFAULT 0,
    "lateMinutes" INTEGER NOT NULL DEFAULT 0,
    "otMinutes" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "leaveTypeId" INTEGER,
    "remarks" TEXT,
    "manualOverride" BOOLEAN NOT NULL DEFAULT false,
    "editedBy" INTEGER,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AttendanceDay_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AttendanceDay_leaveTypeId_fkey" FOREIGN KEY ("leaveTypeId") REFERENCES "LeaveType" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_AttendanceDay" ("date", "editedBy", "employeeId", "id", "inTime", "lateMinutes", "manualOverride", "otMinutes", "outTime", "remarks", "status", "updatedAt", "workedMinutes") SELECT "date", "editedBy", "employeeId", "id", "inTime", "lateMinutes", "manualOverride", "otMinutes", "outTime", "remarks", "status", "updatedAt", "workedMinutes" FROM "AttendanceDay";
DROP TABLE "AttendanceDay";
ALTER TABLE "new_AttendanceDay" RENAME TO "AttendanceDay";
CREATE INDEX "AttendanceDay_date_idx" ON "AttendanceDay"("date");
CREATE INDEX "AttendanceDay_status_idx" ON "AttendanceDay"("status");
CREATE INDEX "AttendanceDay_leaveTypeId_idx" ON "AttendanceDay"("leaveTypeId");
CREATE UNIQUE INDEX "AttendanceDay_employeeId_date_key" ON "AttendanceDay"("employeeId", "date");
CREATE TABLE "new_HrAttendanceDay" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hrEmployeeId" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "inTime" DATETIME,
    "outTime" DATETIME,
    "workedMinutes" INTEGER NOT NULL DEFAULT 0,
    "lateMinutes" INTEGER NOT NULL DEFAULT 0,
    "otMinutes" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "leaveTypeId" INTEGER,
    "remarks" TEXT,
    "manualOverride" BOOLEAN NOT NULL DEFAULT false,
    "editedBy" INTEGER,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HrAttendanceDay_hrEmployeeId_fkey" FOREIGN KEY ("hrEmployeeId") REFERENCES "HrEmployee" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HrAttendanceDay_leaveTypeId_fkey" FOREIGN KEY ("leaveTypeId") REFERENCES "LeaveType" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_HrAttendanceDay" ("date", "editedBy", "hrEmployeeId", "id", "inTime", "lateMinutes", "manualOverride", "otMinutes", "outTime", "remarks", "status", "updatedAt", "workedMinutes") SELECT "date", "editedBy", "hrEmployeeId", "id", "inTime", "lateMinutes", "manualOverride", "otMinutes", "outTime", "remarks", "status", "updatedAt", "workedMinutes" FROM "HrAttendanceDay";
DROP TABLE "HrAttendanceDay";
ALTER TABLE "new_HrAttendanceDay" RENAME TO "HrAttendanceDay";
CREATE INDEX "HrAttendanceDay_date_idx" ON "HrAttendanceDay"("date");
CREATE INDEX "HrAttendanceDay_status_idx" ON "HrAttendanceDay"("status");
CREATE INDEX "HrAttendanceDay_leaveTypeId_idx" ON "HrAttendanceDay"("leaveTypeId");
CREATE UNIQUE INDEX "HrAttendanceDay_hrEmployeeId_date_key" ON "HrAttendanceDay"("hrEmployeeId", "date");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "LeaveType_code_key" ON "LeaveType"("code");

-- CreateIndex
CREATE INDEX "LeaveAdjustment_employeeId_year_idx" ON "LeaveAdjustment"("employeeId", "year");

-- CreateIndex
CREATE INDEX "LeaveAdjustment_hrEmployeeId_year_idx" ON "LeaveAdjustment"("hrEmployeeId", "year");

-- Seed: the leave types the factory starts with. The admin sets EL's quota and the carry limits.
INSERT INTO "LeaveType" ("code", "nameEn", "nameHi", "namePa", "quota", "carryMax", "sort") VALUES ('CL','Casual Leave','आकस्मिक अवकाश','ਅਚਨਚੇਤ ਛੁੱਟੀ',7,0,1),('SL','Sick Leave','बीमारी अवकाश','ਬੀਮਾਰੀ ਛੁੱਟੀ',6,0,2),('EL','Earned Leave','अर्जित अवकाश','ਕਮਾਈ ਛੁੱਟੀ',0,0,3);
