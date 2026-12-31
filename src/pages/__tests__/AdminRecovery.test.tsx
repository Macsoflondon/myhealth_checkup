import { fireEvent, render, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { invoke, toast } = vi.hoisted(() => ({
  invoke: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke } },
}));
vi.mock("@/components/ui/sonner", () => ({ toast }));
vi.mock("@/lib/router-compat", () => ({ useNavigate: () => vi.fn() }));

import AdminRecovery from "../AdminRecovery";

async function recover(answer: Record<string, unknown>) {
  invoke.mockResolvedValue({ data: answer, error: null });
  const { container, unmount } = render(<AdminRecovery />);
  const type = (value: string) => (input: Element) =>
    fireEvent.change(input, { target: { value } });
  const inputs = [...container.querySelectorAll("input")];
  type("token")(inputs[0]!);
  type("admin@example.test")(inputs[1]!);
  inputs.slice(2).forEach(type("a-new-password-long"));
  fireEvent.submit(container.querySelector("form")!);
  await waitFor(() => expect(toast.success).toHaveBeenCalled());
  unmount();
}

beforeEach(() => vi.clearAllMocks());

it("tells the admin when old backup codes are left, and only then", async () => {
  const message = "Your old backup codes could not be removed.";
  await recover({ success: true, message, backupCodesLeft: true });
  expect(toast.warning).toHaveBeenCalledWith(message, { duration: Infinity });
  vi.clearAllMocks();
  await recover({ success: true, message: "Done.", backupCodesLeft: false });
  expect(toast.warning).not.toHaveBeenCalled();
});
