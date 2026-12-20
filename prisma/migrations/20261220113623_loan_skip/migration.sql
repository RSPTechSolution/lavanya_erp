-- CreateTable
CREATE TABLE "LoanSkip" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "loanId" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "reason" TEXT,
    "createdBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LoanSkip_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HrLoanSkip" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "loanId" INTEGER NOT NULL,
    "month" TEXT NOT NULL,
    "reason" TEXT,
    "createdBy" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HrLoanSkip_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "HrLoan" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "LoanSkip_loanId_month_key" ON "LoanSkip"("loanId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "HrLoanSkip_loanId_month_key" ON "HrLoanSkip"("loanId", "month");
