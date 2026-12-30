import { describe, expect, it } from "vitest";
import { countUnmappedTests } from "./unmapped-tests";

describe("unmapped provider tests", () => {
  it("counts active tests with no mapping row by id or by provider and name", () => {
    const tests = [
      { id: "1", provider_id: "medichecks", test_name: "Iron" },
      { id: "2", provider_id: "medichecks", test_name: "Thyroid" },
      { id: "3", provider_id: "randox", test_name: "Iron" },
      { id: "4", provider_id: "randox", test_name: "Liver" },
    ];
    const mappings = [
      {
        provider_test_uuid: "1",
        provider_id: "medichecks",
        provider_test_name: "Old name",
      },
      {
        provider_test_uuid: null,
        provider_id: "medichecks",
        provider_test_name: "Thyroid",
      },
      {
        provider_test_uuid: null,
        provider_id: "medichecks",
        provider_test_name: "Iron",
      },
      {
        provider_test_uuid: "gone",
        provider_id: null,
        provider_test_name: null,
      },
    ];
    expect(countUnmappedTests(tests, mappings)).toEqual({
      activeTests: 4,
      unmapped: 2,
    });
  });

  it("reports every test as unmapped when there are no mappings", () => {
    expect(
      countUnmappedTests([{ id: "1", provider_id: "p", test_name: "t" }], []),
    ).toEqual({ activeTests: 1, unmapped: 1 });
    expect(countUnmappedTests([], [])).toEqual({ activeTests: 0, unmapped: 0 });
  });
});
