import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { AutoTranslatePage } from "./AutoTranslatePage";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke } },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "fr" } }),
}));
vi.mock("@/lib/router-compat", () => ({
  useLocation: () => ({ pathname: "/find-test" }),
}));

describe("AutoTranslatePage", () => {
  beforeEach(() => {
    localStorage.clear();
    invoke.mockReset().mockResolvedValue({ data: { translations: {} } });
  });

  it("sends the page's own words and never a visitor's", async () => {
    render(
      <>
        <p>An unusual heading for this page</p>
        <div data-no-translate="true">
          <p>I feel very tired and my mother has diabetes</p>
          <button title="A private title">Private words</button>
        </div>
        <AutoTranslatePage />
      </>,
    );
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    const sent = JSON.stringify(invoke.mock.calls);
    expect(sent).toContain("An unusual heading for this page");
    expect(sent).not.toMatch(/tired|diabetes|[Pp]rivate/);
  });
});
