import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Backup codes made before 31/12/2026 are stored in an older format. They
 * still work, and the card asks their owner to regenerate them. The browser
 * never deletes a code itself: it holds no right to.
 */
const mocks = vi.hoisted(() => ({
  listFactors: vi.fn(),
  unenroll: vi.fn(),
  from: vi.fn(),
  getBackupCodeStatus: vi.fn(),
  replaceBackupCodes: vi.fn(),
  discardBackupCodes: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { mfa: { listFactors: mocks.listFactors, unenroll: mocks.unenroll } },
    from: mocks.from,
  },
}));
vi.mock("@/context/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1", email: "owner@example.test" },
    refreshMfaState: vi.fn(),
  }),
}));
vi.mock("@/lib/mfa", () => ({
  getBackupCodeStatus: mocks.getBackupCodeStatus,
  replaceBackupCodes: mocks.replaceBackupCodes,
  discardBackupCodes: mocks.discardBackupCodes,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { MfaEnrollment } = await import("./MfaEnrollment");

const NOTICE = /date from before 31 December 2026/;
const factor = (status: string) => ({
  id: "f1",
  factor_type: "totp",
  status,
  friendly_name: "Authenticator",
});

beforeEach(() => {
  mocks.listFactors.mockResolvedValue({
    data: { all: [factor("verified")] },
    error: null,
  });
  mocks.getBackupCodeStatus.mockResolvedValue({ unused: 10, oldFormat: false });
  mocks.unenroll.mockResolvedValue({ error: null });
  mocks.discardBackupCodes.mockResolvedValue(true);
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("MfaEnrollment", () => {
  it("asks the owner of old-format codes to regenerate them", async () => {
    mocks.getBackupCodeStatus.mockResolvedValue({ unused: 7, oldFormat: true });
    render(<MfaEnrollment />);
    expect(await screen.findByText(NOTICE)).toBeTruthy();
    expect(screen.getByText("Regenerate your backup codes")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Regenerate backup codes/ }),
    ).toBeTruthy();
  });

  it("says nothing about the format of new codes, or when the codes cannot be read", async () => {
    render(<MfaEnrollment />);
    await screen.findByRole("button", { name: /Regenerate backup codes/ });
    expect(screen.queryByText(NOTICE)).toBeNull();
    cleanup();
    mocks.getBackupCodeStatus.mockResolvedValue(null);
    render(<MfaEnrollment />);
    await screen.findByRole("button", { name: /Regenerate backup codes/ });
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("says nothing while two-step verification is off", async () => {
    mocks.listFactors.mockResolvedValue({ data: { all: [] }, error: null });
    mocks.getBackupCodeStatus.mockResolvedValue({ unused: 3, oldFormat: true });
    render(<MfaEnrollment />);
    await screen.findByText("Not set up yet");
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("drops the notice once the codes are regenerated", async () => {
    mocks.getBackupCodeStatus.mockResolvedValue({ unused: 7, oldFormat: true });
    mocks.replaceBackupCodes.mockResolvedValue(["ABCDE-FGHJK"]);
    render(<MfaEnrollment />);
    await screen.findByText(NOTICE);
    await userEvent.click(
      screen.getByRole("button", { name: /Regenerate backup codes/ }),
    );
    expect(await screen.findByText("ABCDE-FGHJK")).toBeTruthy();
    expect(screen.queryByText(NOTICE)).toBeNull();
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("leaves the removal of codes to the server when two-step verification is turned off", async () => {
    render(<MfaEnrollment />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Remove factor" }),
    );
    await waitFor(() =>
      expect(mocks.discardBackupCodes).toHaveBeenCalledTimes(1),
    );
    expect(mocks.unenroll).toHaveBeenCalledWith({ factorId: "f1" });
    // No direct write to the table: the session holds no right to delete.
    expect(mocks.from).not.toHaveBeenCalled();
  });
});
