import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { listedRow } from "@/test/hard-rows";
import { TestProviders } from "@/test/test-providers";

const none = vi.hoisted(() => () => null);
vi.mock("@/components/layout/Header", () => ({ default: none }));
vi.mock("@/components/layout/Footer", () => ({ default: none }));
vi.mock("@/components/sections/QuizCTABanner", () => ({ default: none }));
vi.mock("@/context/AuthContext", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ children, to }: { children?: React.ReactNode; to?: string }) => (
    <a href={to}>{children}</a>
  ),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
}));
const rows = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock("@/services/cancer-tests", () => ({
  getCancerTests: async () => rows.list,
}));

import CancerComparisonPage from "@/pages/CancerComparisonPage";

describe("a test on the cancer comparison page", () => {
  it("counts what its provider counts", async () => {
    rows.list = [
      listedRow({
        test_name: "TruCheck",
        measurement_type: "cancers",
        biomarker_count: 18,
      }),
      listedRow({
        test_name: "Profile",
        biomarker_count: 5,
        panel_label: "5 tests listed, including 1 panel",
      }),
      listedRow({ test_name: "PSA", biomarker_count: 1 }),
      listedRow({ test_name: "Silent" }),
    ];
    render(<CancerComparisonPage />, { wrapper: TestProviders });
    expect(await screen.findByText("18 cancer types")).toBeTruthy();
    expect(screen.queryByText("18 biomarkers")).toBeNull();
    expect(screen.getByText("5 tests listed, including 1 panel")).toBeTruthy();
    expect(screen.getByText("1 biomarker")).toBeTruthy();
    expect(screen.getByText("Biomarkers not stated")).toBeTruthy();
  });
});
