-- Hindi and Punjabi spellings of names, and the list of department and designation words
ALTER TABLE "Employee" ADD COLUMN "nameHi" TEXT;
ALTER TABLE "Employee" ADD COLUMN "namePa" TEXT;
ALTER TABLE "Employee" ADD COLUMN "fatherNameHi" TEXT;
ALTER TABLE "Employee" ADD COLUMN "fatherNamePa" TEXT;
ALTER TABLE "HrEmployee" ADD COLUMN "nameHi" TEXT;
ALTER TABLE "HrEmployee" ADD COLUMN "namePa" TEXT;
ALTER TABLE "HrEmployee" ADD COLUMN "fatherNameHi" TEXT;
ALTER TABLE "HrEmployee" ADD COLUMN "fatherNamePa" TEXT;

CREATE TABLE "Term" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "kind" TEXT NOT NULL,
    "en" TEXT NOT NULL,
    "hi" TEXT,
    "pa" TEXT
);

CREATE UNIQUE INDEX "Term_kind_en_key" ON "Term"("kind", "en");
