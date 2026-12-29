import { describe, expect, it } from "vitest";
import { catalogueRows, priceRange, type Listing } from "./catalogue-rows";

const master = (id: string, test_name: string) => ({
  id,
  test_name,
  category: "general",
  sample_type: "blood",
  biomarkers: [],
});
const listing = (
  id: string,
  provider_id: string,
  test_name: string,
  price: number | null,
): Listing => ({ id, provider_id, test_name, price, category: null });

describe("catalogueRows", () => {
  const listings = [
    listing("l1", "medichecks", "Iron Blood Test", 39),
    listing("l2", "randox", "Ironman Full Body Check", 299),
    listing("l3", "clinilabs", "Iron", null),
  ];

  it("links by the mapping, not by names that contain each other", () => {
    const [iron] = catalogueRows([master("m1", "Iron")], listings, [
      {
        test_master_id: "m1",
        provider_id: "medichecks",
        provider_test_uuid: "l1",
        provider_test_name: "Anything",
      },
      {
        test_master_id: "m1",
        provider_id: "clinilabs",
        provider_test_uuid: null,
        provider_test_name: "Iron",
      },
    ]);
    expect(iron.providers.map((p) => p.id)).toEqual(["l3", "l1"]);
    expect(priceRange(iron)).toEqual({ min: 39, max: 39 });
  });

  it("leaves out a link to a test that is no longer listed", () => {
    const [row] = catalogueRows([master("m1", "Iron")], listings, [
      {
        test_master_id: "m1",
        provider_id: "randox",
        provider_test_uuid: "gone",
        provider_test_name: "Ironman Full Body Check",
      },
    ]);
    expect(row.providers).toEqual([]);
    expect(priceRange(row)).toBeNull();
  });
});
