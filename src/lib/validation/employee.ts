import { z } from "zod";
import { langOrNull } from "@/i18n/langs";

const opt = (re: RegExp, msg: string, transform?: (s: string) => string) =>
  z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v ? (transform ? transform(v) : v) : null))
    .refine((v) => v === null || re.test(v), msg);

const optText = z.string().trim().optional().nullable().transform((v) => (v ? v : null));
/** A Hindi or Punjabi name: absent stays absent (keep what is stored), empty means "let the app spell it". */
const optName = z.string().trim().optional().nullable().transform((v) => (v === undefined ? undefined : v || null));
const optDate = z
  .union([z.string(), z.date()])
  .optional()
  .nullable()
  .transform((v) => (v ? new Date(v) : null))
  .refine((d) => d === null || !isNaN(d.getTime()), "Enter a valid date");
const bool = z.union([z.boolean(), z.string()]).optional().transform((v) => v === true || v === "true" || v === "on" || v === "Y" || v === "y");

export const employeeSchema = z.object({
  empCode: z.string().trim().min(1, "Employee code is required"),
  name: z.string().trim().min(1, "Name is required"),
  fatherName: optText,
  nameHi: optName,
  namePa: optName,
  fatherNameHi: optName,
  fatherNamePa: optName,
  dob: optDate,
  gender: optText,
  doj: optDate,
  dol: optDate,
  department: optText,
  designation: optText,
  mobile: opt(/^[6-9]\d{9}$/, "Mobile must be 10 digits"),
  address: optText,
  bankName: optText,
  accountNo: opt(/^\d{6,20}$/, "Account number must be 6–20 digits"),
  ifsc: opt(/^[A-Z]{4}0[A-Z0-9]{6}$/, "IFSC looks wrong (e.g. PUNB0123400)", (s) => s.toUpperCase()),
  pan: opt(/^[A-Z]{5}\d{4}[A-Z]$/, "PAN looks wrong (e.g. ABCDE1234F)", (s) => s.toUpperCase()),
  aadhaar: opt(/^\d{12}$/, "Aadhaar must be 12 digits", (s) => s.replace(/\s/g, "")),
  uan: opt(/^\d{12}$/, "UAN must be 12 digits"),
  pfNo: optText,
  esiIp: opt(/^\d{10}$/, "ESI IP number must be 10 digits"),
  pfEsiCovered: bool,
  pfApplicable: bool,
  esiApplicable: bool,
  active: bool,
  deviceUserId: optText,
  slipLanguage: z
    .string()
    .trim()
    .optional()
    .nullable()
    .refine((v) => !v || langOrNull(v) !== null, "Slip language must be EN, HI or PA")
    .transform((v) => (v ? langOrNull(v) : null)),
  shiftId: z.union([z.number(), z.string()]).optional().nullable().transform((v) => (v === "" || v == null ? null : Number(v))),
});

export type EmployeeInput = z.infer<typeof employeeSchema>;

export const salarySchema = z.object({
  effectiveFrom: z.union([z.string(), z.date()]).transform((v) => new Date(v)).refine((d) => !isNaN(d.getTime()), "Enter a valid date"),
  basic: z.coerce.number().min(0),
  da: z.coerce.number().min(0).default(0),
  hra: z.coerce.number().min(0).default(0),
  conveyance: z.coerce.number().min(0).default(0),
  otherAllowance: z.coerce.number().min(0).default(0),
  otRatePerHour: z.coerce.number().min(0).default(0),
});
export type SalaryInput = z.infer<typeof salarySchema>;
