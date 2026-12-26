import type { Prisma } from "@prisma/client";
import { nameFieldsFor } from "@/lib/names/fill";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { syncHrLoans, type LoanSync } from "./loanSync";
import { oldestSalaryFirst } from "@/lib/payroll/salary";

/** Main-table employees eligible to be generated into HR's separate table (those with PF/ESI). */
export const ELIGIBLE_FOR_HR_WHERE: Prisma.EmployeeWhereInput = {
  pfEsiCovered: true,
  OR: [{ pfApplicable: true }, { esiApplicable: true }],
};

export type GenerateResult = LoanSync & {
  created: number;
  skipped: number;
  totalEligible: number;
};

/**
 * Copy PF/ESI-eligible employees from the main Employee table into HrEmployee (along with
 * their salary structures). Already-generated employees are skipped so HR edits
 * in HrEmployee are never overwritten (except an empty slip language, which is filled from the source), and
 * main tables are never modified. Every run also brings over the admin's loans (see syncHrLoans).
 */
export async function generateHrEmployees(userId?: number): Promise<GenerateResult> {
  const [eligible, existing] = await Promise.all([
    prisma.employee.findMany({
      where: ELIGIBLE_FOR_HR_WHERE,
      orderBy: { empCode: "asc" },
      include: {
        salaries: { orderBy: oldestSalaryFirst },
      },
    }),
    prisma.hrEmployee.findMany({
      select: { id: true, sourceEmployeeId: true, empCode: true, deviceUserId: true, slipLanguage: true },
    }),
  ]);

  const usedSourceIds = new Set(existing.map((x) => x.sourceEmployeeId).filter((id): id is number => id != null));
  const usedEmpCodes = new Set(existing.map((x) => x.empCode));
  const usedDeviceIds = new Set(existing.map((x) => x.deviceUserId).filter((d): d is string => !!d));

  let created = 0;
  let skipped = 0;

  const loans = await prisma.$transaction(
    async (tx) => {
      const hrBySource = new Map(existing.filter((x) => x.sourceEmployeeId != null).map((x) => [x.sourceEmployeeId!, x]));
      for (const e of eligible) {
        if (usedSourceIds.has(e.id) || usedEmpCodes.has(e.empCode)) {
          // Already generated: only an empty slip language is filled in; anything HR set stays.
          const hr = hrBySource.get(e.id);
          if (hr && hr.slipLanguage == null && e.slipLanguage) {
            await tx.hrEmployee.update({ where: { id: hr.id }, data: { slipLanguage: e.slipLanguage } });
          }
          skipped++;
          continue;
        }
        let deviceUserId = e.deviceUserId;
        if (deviceUserId && usedDeviceIds.has(deviceUserId)) deviceUserId = null;
        if (deviceUserId) usedDeviceIds.add(deviceUserId);

        const hrEmp = await tx.hrEmployee.create({
          data: {
            sourceEmployeeId: e.id,
            empCode: e.empCode,
            name: e.name,
            fatherName: e.fatherName,
            // the admin's Hindi and Punjabi names; the app spells any that are empty
            ...nameFieldsFor(null, e, e),
            dob: e.dob,
            gender: e.gender,
            doj: e.doj,
            dol: e.dol,
            department: e.department,
            designation: e.designation,
            mobile: e.mobile,
            address: e.address,
            bankName: e.bankName,
            accountNo: e.accountNo,
            ifsc: e.ifsc,
            pan: e.pan,
            aadhaar: e.aadhaar,
            uan: e.uan,
            pfNo: e.pfNo,
            esiIp: e.esiIp,
            pfEsiCovered: e.pfEsiCovered,
            pfApplicable: e.pfApplicable,
            esiApplicable: e.esiApplicable,
            active: e.active,
            deviceUserId,
            slipLanguage: e.slipLanguage,
            shiftId: e.shiftId,
          },
        });

        if (e.salaries.length > 0) {
          await tx.hrSalaryStructure.createMany({
            data: e.salaries.map((s) => ({
              hrEmployeeId: hrEmp.id,
              effectiveFrom: s.effectiveFrom,
              basic: s.basic,
              da: s.da,
              hra: s.hra,
              conveyance: s.conveyance,
              otherAllowance: s.otherAllowance,
              otRatePerHour: s.otRatePerHour,
            })),
          });
        }

        usedSourceIds.add(e.id);
        usedEmpCodes.add(e.empCode);
        created++;
      }
      return syncHrLoans(tx);
    },
    { timeout: 60_000 },
  );

  if (userId != null) {
    await audit(userId, "HrEmployee", 0, "CREATE", { generated: created, skipped, totalEligible: eligible.length, ...loans });
  }

  return { created, skipped, totalEligible: eligible.length, ...loans };
}
