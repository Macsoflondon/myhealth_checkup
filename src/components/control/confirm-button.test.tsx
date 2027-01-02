import { fireEvent, render, screen } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

// A dialog that stays on screen after its action is pressed, as the real one
// does for the length of its closing animation.
vi.mock("@/components/ui/alert-dialog", () => {
  const Pass = ({ children }: { children?: ReactNode }) => (
    <div>{children}</div>
  );
  return {
    AlertDialog: ({
      open,
      children,
    }: {
      open: boolean;
      children: ReactNode;
    }) => (open ? <div role="alertdialog">{children}</div> : null),
    AlertDialogContent: Pass,
    AlertDialogHeader: Pass,
    AlertDialogFooter: Pass,
    AlertDialogTitle: Pass,
    AlertDialogDescription: Pass,
    AlertDialogCancel: ({ children }: { children: ReactNode }) => (
      <button type="button">{children}</button>
    ),
    AlertDialogAction: ({
      children,
      onClick,
    }: {
      children: ReactNode;
      onClick: () => void;
    }) => (
      <button type="button" onClick={onClick}>
        {children}
      </button>
    ),
  };
});

import { ConfirmButton } from "./confirm-button";

const setup = (pending = false) => {
  const onConfirm = vi.fn();
  render(
    <ConfirmButton
      title="Check every link?"
      description="This reads each provider page once."
      confirmLabel="Check links"
      pending={pending}
      onConfirm={onConfirm}
    >
      Check links now
    </ConfirmButton>,
  );
  return onConfirm;
};

describe("ConfirmButton", () => {
  it("does nothing until the question is answered", () => {
    const onConfirm = setup();
    fireEvent.click(screen.getByRole("button", { name: "Check links now" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "This reads each provider page once.",
    );
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("confirms once however often the answer is pressed", () => {
    const onConfirm = setup();
    fireEvent.click(screen.getByRole("button", { name: "Check links now" }));
    const answer = screen.getByRole("button", { name: "Check links" });
    fireEvent.click(answer);
    fireEvent.click(answer);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    // Asking again is a new question.
    fireEvent.click(screen.getByRole("button", { name: "Check links now" }));
    fireEvent.click(screen.getByRole("button", { name: "Check links" }));
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("does nothing while the action runs, and says so", () => {
    setup(true);
    const button = screen.getByRole("button", { name: "Check links now" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

/**
 * A dialog of its own has no guard against a second press while it closes. The
 * category check had one: its second answer, "not changed", replaced the first.
 */
it("is the only question of its kind in Crux Control", () => {
  const files = ["src/components", "src/pages"].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((name) =>
        folder === "src/pages"
          ? /^Admin[^/]*\.tsx$/.test(name)
          : /^(?:admin|control|os)\/.*\.tsx$/.test(name),
      )
      .map((name) => `${folder}/${name}`),
  );
  expect(files.length).toBeGreaterThan(60);
  expect(
    files.filter((file) =>
      /from\s+["'][^"']*\/alert-dialog["']/.test(readFileSync(file, "utf8")),
    ),
  ).toEqual(["src/components/control/confirm-button.tsx"]);
});
