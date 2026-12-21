-- AlterTable
ALTER TABLE "HrLoan" ADD COLUMN "sourceLoanId" INTEGER;

-- CreateIndex
CREATE UNIQUE INDEX "HrLoan_sourceLoanId_key" ON "HrLoan"("sourceLoanId");
