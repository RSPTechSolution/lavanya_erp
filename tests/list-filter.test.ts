import { describe, it, expect } from "vitest";
import { matches, pageOf, PER_PAGE } from "@/lib/ui/list";

describe("matches", () => {
  const r = { id: 1, text: "li001 shankar prasad शंकर production", dept: "Production", tags: ["all", "leave"] };
  it("finds by every word of the search, any case", () => {
    expect(matches(r, { q: "shan pra", dept: "", tab: "all" })).toBe(true);
    expect(matches(r, { q: "LI001", dept: "", tab: "all" })).toBe(true);
    expect(matches(r, { q: "  ", dept: "", tab: "all" })).toBe(true);
    expect(matches(r, { q: "raju", dept: "", tab: "all" })).toBe(false);
  });
  it("keeps to the department and the tab", () => {
    expect(matches(r, { q: "", dept: "Packing", tab: "all" })).toBe(false);
    expect(matches(r, { q: "", dept: "", tab: "late" })).toBe(false);
    expect(matches(r, { q: "", dept: "Production", tab: "leave" })).toBe(true);
  });
});

describe("pageOf", () => {
  it("cuts rows into pages and keeps the page in range", () => {
    expect(pageOf(70, 1, 25)).toEqual({ page: 1, from: 0, to: 25, pages: 3 });
    expect(pageOf(70, 3, 25)).toEqual({ page: 3, from: 50, to: 70, pages: 3 });
    expect(pageOf(70, 9, 25).page).toBe(3);
    expect(pageOf(70, 0, 25).page).toBe(1);
    expect(pageOf(0, 1, 25)).toEqual({ page: 1, from: 0, to: 0, pages: 1 });
    expect(PER_PAGE).toEqual([25, 50, 100]);
  });
});
