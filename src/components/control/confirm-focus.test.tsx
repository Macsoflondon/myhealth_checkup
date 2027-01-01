/** Where the keyboard goes when a dialog closes, with the real dialogs. */
import { act, render, screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import { useState } from "react";
import { expect, it } from "vitest";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ConfirmButton } from "./confirm-button";

function Sync({ busyWithAny = false }: { busyWithAny?: boolean }) {
  const [pending, setPending] = useState(false);
  return (
    <ConfirmButton
      title="Sync every provider?"
      description="Prices can change."
      confirmLabel="Start"
      pending={pending}
      disabled={busyWithAny && pending}
      onConfirm={() => setPending(true)}
    >
      Sync now
    </ConfirmButton>
  );
}

const button = (name: string) => screen.getByRole("button", { name });
const open = () => {
  act(() => button("Sync now").focus());
  fireEvent.click(button("Sync now"));
};

it("goes back to the button after Cancel and after Escape", async () => {
  render(<Sync />);
  open();
  fireEvent.click(button("Cancel"));
  await waitFor(() => expect(button("Sync now")).toHaveFocus());
  open();
  fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
  await waitFor(() => expect(button("Sync now")).toHaveFocus());
});

it("goes back to the button while the action it started still runs", async () => {
  render(<Sync />);
  open();
  fireEvent.click(button("Start"));
  await waitFor(() => expect(button("Sync now")).toHaveFocus());
  expect(button("Sync now")).toHaveAttribute("aria-disabled", "true");
});

it("keeps the keyboard on a button that its page also disables while anything runs", async () => {
  render(<Sync busyWithAny />);
  open();
  fireEvent.click(button("Start"));
  await waitFor(() => expect(button("Sync now")).toHaveFocus());
  expect(button("Sync now")).not.toBeDisabled();
  // A press of Enter or Space reaches the page as a click. It asks nothing.
  fireEvent.click(button("Sync now"));
  expect(screen.queryByRole("alertdialog")).toBeNull();
});

it("goes back to the button that opened it, not to the dialog's own trigger", async () => {
  function Page() {
    const [shown, setShown] = useState(false);
    return (
      <>
        <Dialog open={shown} onOpenChange={setShown}>
          <DialogTrigger>Add</DialogTrigger>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle>Recipient</DialogTitle>
          </DialogContent>
        </Dialog>
        <button type="button" onClick={() => setShown(true)}>
          Edit
        </button>
      </>
    );
  }
  render(<Page />);
  act(() => button("Edit").focus());
  fireEvent.click(button("Edit"));
  fireEvent.click(button("Close"));
  await waitFor(() => expect(button("Edit")).toHaveFocus());
});
