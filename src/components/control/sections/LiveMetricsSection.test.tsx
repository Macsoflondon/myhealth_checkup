import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { from, filters } = vi.hoisted(() => ({
  from: vi.fn(),
  filters: new Map<string, ReturnType<typeof vi.fn>>(),
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));

import LiveMetricsSection from "./LiveMetricsSection";

describe("live metrics timestamp filters", () => {
  it("uses received_at only for CSP reports and retains created_at for the other tables", async () => {
    from.mockImplementation((table: string) => {
      const gte = vi.fn().mockResolvedValue({ count: 0 });
      filters.set(table, gte);
      return { select: () => ({ gte }) };
    });

    render(<LiveMetricsSection />);

    await waitFor(() => expect(from).toHaveBeenCalledTimes(3));
    expect(filters.get("csp_reports")).toHaveBeenCalledWith(
      "received_at",
      expect.any(String),
    );
    for (const table of ["api_rate_limits", "audit_logs"]) {
      expect(filters.get(table)).toHaveBeenCalledWith(
        "created_at",
        expect.any(String),
      );
    }
  });
});
