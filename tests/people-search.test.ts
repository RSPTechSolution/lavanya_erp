import { describe, it, expect } from "vitest";
import { findPeople, type PersonOption } from "@/lib/ui/people";

const P: PersonOption[] = [
  { id: 1, code: "011", name: "Ram Kumar", sub: "Production" },
  { id: 2, code: "T001", name: "Harjeet Kaur", sub: "Packing" },
  { id: 3, code: "T002", name: "Rajesh Kumar", sub: "Forging" },
  { id: 4, code: "T004", name: "अमनदीप कौर", alt: "Amandeep Kaur", sub: "Quality" },
  { id: 5, code: "T104", name: "Kumar Sanu", sub: "Packing" },
];
const ids = (q: string) => findPeople(P, q).map((p) => p.id);

describe("employee search box", () => {
  it("shows everyone, in the given order, when nothing is typed", () => {
    expect(ids("")).toEqual([1, 2, 3, 4, 5]);
    expect(ids("   ")).toEqual([1, 2, 3, 4, 5]);
  });

  it("finds by any part of the name, code or department, ignoring case", () => {
    expect(ids("harj")).toEqual([2]);
    expect(ids("t002")).toEqual([3]);
    expect(ids("PACK")).toEqual([2, 5]);
  });

  it("needs every typed word to match", () => {
    expect(ids("kumar pack")).toEqual([5]);
    expect(ids("kumar zzz")).toEqual([]);
  });

  it("finds a Hindi-shown name by its English name too", () => {
    expect(ids("amandeep")).toEqual([4]);
    expect(ids("अमन")).toEqual([4]);
  });

  it("puts an exact code first, then codes and names that start with the text", () => {
    expect(ids("t004")).toEqual([4]);
    expect(ids("kumar")).toEqual([5, 1, 3]);
    expect(ids("4")).toEqual([4, 5]);
  });

  it("stops at the limit", () => {
    expect(findPeople(P, "", 2).map((p) => p.id)).toEqual([1, 2]);
  });
});
