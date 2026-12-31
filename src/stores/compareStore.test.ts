import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompareTestData } from "@/types";
import { MAX_COMPARE_IDS } from "@/lib/compareUrl";
import { compareStore } from "./compareStore";

const test = (id: string, over: Partial<CompareTestData> = {}) =>
  ({
    id,
    name: id,
    provider: "Medichecks",
    price: 10,
    category: "",
    description: "",
    available: true,
    providerLogo: "",
    features: { turnaround: "", collection: "" },
    collection_routes: null,
    ...over,
  }) satisfies CompareTestData;
const ids = () => compareStore.getAll().map((t) => t.id);

beforeEach(() => compareStore.clear());
afterEach(() => vi.resetModules());

describe("the compare selection", () => {
  it("refuses a test past the limit, and says so", () => {
    for (let i = 0; i < MAX_COMPARE_IDS; i++)
      expect(compareStore.add(test(`t${i}`))).toBe("added");
    expect(compareStore.add(test("extra"))).toBe("full");
    expect(compareStore.toggle(test("extra"))).toBe("full");
    expect(ids()).toHaveLength(MAX_COMPARE_IDS);
    expect(ids()).not.toContain("extra");
    // Room again once one goes.
    expect(compareStore.toggle(test("t0"))).toBe("removed");
    expect(compareStore.add(test("extra"))).toBe("added");
  });

  it("says why it added nothing", () => {
    compareStore.add(test("a"));
    expect(compareStore.add(test("a"))).toBe("already");
    expect(compareStore.add(test("unlisted-x"))).toBe("not_selectable");
  });

  it("keeps the order it is given, up to the limit", () => {
    compareStore.set(["c", "a", "b"].map((id) => test(id)));
    expect(ids()).toEqual(["c", "a", "b"]);
    compareStore.set(Array.from({ length: 9 }, (_, i) => test(`n${i}`)));
    expect(ids()).toEqual(["n0", "n1", "n2", "n3", "n4"]);
  });

  it("cuts a longer selection an older page stored", async () => {
    window.localStorage.setItem(
      "mhc:compare:v3",
      JSON.stringify(Array.from({ length: 7 }, (_, i) => test(`s${i}`))),
    );
    vi.resetModules();
    const fresh = await import("./compareStore");
    expect(fresh.compareStore.getAll()).toHaveLength(MAX_COMPARE_IDS);
  });
});
