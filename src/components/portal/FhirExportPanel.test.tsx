import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FhirExportPanel } from "./FhirExportPanel";

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: {
      invoke: () => Promise.resolve({ data: { active: true }, error: null }),
    },
    auth: {
      getSession: () =>
        Promise.resolve({ data: { session: { access_token: "t" } } }),
    },
  },
}));

const REFUSED = "We did not send the data. Try again later.";
const saved = vi.fn(() => "blob:x");
const createObjectURL = URL.createObjectURL;

beforeEach(() => {
  URL.createObjectURL = saved;
  vi.stubGlobal("fetch", (input: string, init?: RequestInit) =>
    Promise.resolve(
      init?.method === "POST"
        ? new Response(null, {
            status: 202,
            headers: { "content-location": "https://x.test/status/1" },
          })
        : input.includes("/status/")
          ? Response.json({ output: [{ url: "https://x.test/output/1" }] })
          : Response.json(
              { error: "read_not_recorded", message: REFUSED },
              { status: 503 },
            ),
    ),
  );
});
afterEach(() => {
  URL.createObjectURL = createObjectURL;
  vi.unstubAllGlobals();
});

it("never saves a refused export download as if it were the export", async () => {
  render(<FhirExportPanel />);
  const button = screen.getByRole("button", { name: /async/i });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith(REFUSED), {
    timeout: 4000,
  });
  expect(saved).not.toHaveBeenCalled();
  expect(toast.success).not.toHaveBeenCalled();
});
