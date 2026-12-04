-- AlterTable
ALTER TABLE "HrPunch" ADD COLUMN "forDate" TEXT;

-- AlterTable
ALTER TABLE "Punch" ADD COLUMN "forDate" TEXT;

-- CreateIndex
CREATE INDEX "HrPunch_hrEmployeeId_forDate_idx" ON "HrPunch"("hrEmployeeId", "forDate");

-- CreateIndex
CREATE INDEX "Punch_employeeId_forDate_idx" ON "Punch"("employeeId", "forDate");
