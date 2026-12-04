-- CreateTable
CREATE TABLE "HrEmployee" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "sourceEmployeeId" INTEGER,
    "empCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fatherName" TEXT,
    "dob" DATETIME,
    "gender" TEXT,
    "doj" DATETIME,
    "dol" DATETIME,
    "department" TEXT,
    "designation" TEXT,
    "mobile" TEXT,
    "address" TEXT,
    "bankName" TEXT,
    "accountNo" TEXT,
    "ifsc" TEXT,
    "pan" TEXT,
    "aadhaar" TEXT,
    "uan" TEXT,
    "pfNo" TEXT,
    "esiIp" TEXT,
    "pfEsiCovered" BOOLEAN NOT NULL DEFAULT true,
    "pfApplicable" BOOLEAN NOT NULL DEFAULT true,
    "esiApplicable" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "deviceUserId" TEXT,
    "shiftId" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HrEmployee_sourceEmployeeId_fkey" FOREIGN KEY ("sourceEmployeeId") REFERENCES "Employee" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "HrEmployee_shiftId_fkey" FOREIGN KEY ("shiftId") REFERENCES "Shift" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HrSalaryStructure" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hrEmployeeId" INTEGER NOT NULL,
    "effectiveFrom" DATETIME NOT NULL,
    "basic" REAL NOT NULL DEFAULT 0,
    "da" REAL NOT NULL DEFAULT 0,
    "hra" REAL NOT NULL DEFAULT 0,
    "conveyance" REAL NOT NULL DEFAULT 0,
    "otherAllowance" REAL NOT NULL DEFAULT 0,
    "otRatePerHour" REAL NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HrSalaryStructure_hrEmployeeId_fkey" FOREIGN KEY ("hrEmployeeId") REFERENCES "HrEmployee" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HrPunch" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hrEmployeeId" INTEGER NOT NULL,
    "timestamp" DATETIME NOT NULL,
    "source" TEXT NOT NULL,
    "deviceSerial" TEXT,
    "createdBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HrPunch_hrEmployeeId_fkey" FOREIGN KEY ("hrEmployeeId") REFERENCES "HrEmployee" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HrAttendanceDay" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hrEmployeeId" INTEGER NOT NULL,
    "date" TEXT NOT NULL,
    "inTime" DATETIME,
    "outTime" DATETIME,
    "workedMinutes" INTEGER NOT NULL DEFAULT 0,
    "lateMinutes" INTEGER NOT NULL DEFAULT 0,
    "otMinutes" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "remarks" TEXT,
    "manualOverride" BOOLEAN NOT NULL DEFAULT false,
    "editedBy" INTEGER,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "HrAttendanceDay_hrEmployeeId_fkey" FOREIGN KEY ("hrEmployeeId") REFERENCES "HrEmployee" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HrLoan" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "hrEmployeeId" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "emi" REAL NOT NULL,
    "startMonth" TEXT NOT NULL,
    "balance" REAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "remarks" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HrLoan_hrEmployeeId_fkey" FOREIGN KEY ("hrEmployeeId") REFERENCES "HrEmployee" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HrLoanRepayment" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "loanId" INTEGER NOT NULL,
    "hrPayrollRunId" INTEGER NOT NULL,
    "amount" REAL NOT NULL,
    CONSTRAINT "HrLoanRepayment_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "HrLoan" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HrLoanRepayment_hrPayrollRunId_fkey" FOREIGN KEY ("hrPayrollRunId") REFERENCES "HrPayrollRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HrPayrollRun" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalizedAt" DATETIME
);

-- CreateTable
CREATE TABLE "HrPayslip" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "runId" INTEGER NOT NULL,
    "hrEmployeeId" INTEGER NOT NULL,
    "daysInMonth" INTEGER NOT NULL,
    "paidDays" REAL NOT NULL,
    "ncpDays" REAL NOT NULL,
    "basic" INTEGER NOT NULL,
    "da" INTEGER NOT NULL,
    "hra" INTEGER NOT NULL,
    "conveyance" INTEGER NOT NULL,
    "otherAllowance" INTEGER NOT NULL,
    "otPay" INTEGER NOT NULL,
    "gross" INTEGER NOT NULL,
    "pfWage" INTEGER NOT NULL,
    "esiWage" INTEGER NOT NULL,
    "pfEmployee" INTEGER NOT NULL,
    "eps" INTEGER NOT NULL,
    "pfEmployerEpf" INTEGER NOT NULL,
    "esiEmployee" INTEGER NOT NULL,
    "esiEmployer" INTEGER NOT NULL,
    "lwfEmployee" INTEGER NOT NULL,
    "lwfEmployer" INTEGER NOT NULL,
    "loanDeduction" INTEGER NOT NULL,
    "advanceDeduction" INTEGER NOT NULL,
    "otherDeduction" INTEGER NOT NULL,
    "totalDeductions" INTEGER NOT NULL,
    "netPay" INTEGER NOT NULL,
    "warnings" TEXT NOT NULL DEFAULT '',
    CONSTRAINT "HrPayslip_runId_fkey" FOREIGN KEY ("runId") REFERENCES "HrPayrollRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HrPayslip_hrEmployeeId_fkey" FOREIGN KEY ("hrEmployeeId") REFERENCES "HrEmployee" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "HrEmployee_sourceEmployeeId_key" ON "HrEmployee"("sourceEmployeeId");

-- CreateIndex
CREATE UNIQUE INDEX "HrEmployee_empCode_key" ON "HrEmployee"("empCode");

-- CreateIndex
CREATE UNIQUE INDEX "HrEmployee_deviceUserId_key" ON "HrEmployee"("deviceUserId");

-- CreateIndex
CREATE UNIQUE INDEX "HrPunch_hrEmployeeId_timestamp_key" ON "HrPunch"("hrEmployeeId", "timestamp");

-- CreateIndex
CREATE UNIQUE INDEX "HrAttendanceDay_hrEmployeeId_date_key" ON "HrAttendanceDay"("hrEmployeeId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "HrPayrollRun_year_month_key" ON "HrPayrollRun"("year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "HrPayslip_runId_hrEmployeeId_key" ON "HrPayslip"("runId", "hrEmployeeId");
