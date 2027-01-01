/** Where the keyboard is while a button waits, and after it has gone. */
import { readdirSync, readFileSync } from "node:fs";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { BusyButton } from "./busy-button";
import { useFocusRescue } from "./use-focus-rescue";

const button = (name: string) => screen.getByRole("button", { name });

it("keeps the keyboard while it runs and once nothing is left to do", () => {
  const press = vi.fn();
  const show = (busy: boolean, disabled: boolean) => (
    <BusyButton busy={busy} disabled={disabled} onClick={press}>
      Refresh
    </BusyButton>
  );
  const { rerender } = render(show(false, false));
  act(() => button("Refresh").focus());
  fireEvent.click(button("Refresh"));
  rerender(show(true, false));
  expect(button("Refresh")).toHaveFocus();
  expect(button("Refresh")).toHaveAttribute("aria-disabled", "true");
  expect(screen.getByText("Loading")).toHaveAttribute("aria-live", "polite");
  rerender(show(false, true));
  expect(button("Refresh")).toHaveFocus();
  expect(button("Refresh")).not.toHaveAttribute("disabled");
  expect(screen.queryByText("Loading")).toBeNull();
  fireEvent.click(button("Refresh"));
  expect(press).toHaveBeenCalledTimes(1);
  act(() => button("Refresh").blur());
  expect(button("Refresh")).toBeDisabled();
});

it("says nothing when the figures refresh by themselves", () => {
  render(<BusyButton busy>Refresh</BusyButton>);
  expect(screen.queryByText("Loading")).toBeNull();
});

it("does not send a form twice", () => {
  const send = vi.fn((event: React.FormEvent) => event.preventDefault());
  render(
    <form onSubmit={send}>
      <BusyButton type="submit" busy>
        Save
      </BusyButton>
    </form>,
  );
  fireEvent.click(button("Save"));
  expect(send).not.toHaveBeenCalled();
});

it("moves the keyboard to the list when the row that held it goes", async () => {
  function Page() {
    useFocusRescue();
    const [rows, setRows] = useState(["a", "b"]);
    return (
      <main>
        <table>
          <tbody>
            {rows.map((row) => (
              <tr key={row}>
                <td>
                  <button
                    onClick={() => setRows(rows.filter((r) => r !== row))}
                  >
                    Resolve {row}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </main>
    );
  }
  render(<Page />);
  act(() => button("Resolve a").focus());
  fireEvent.click(button("Resolve a"));
  await waitFor(() => expect(screen.getByRole("table")).toHaveFocus());
  // A control that goes while the admin is elsewhere moves nothing.
  act(() => button("Resolve b").focus());
  act(() => button("Resolve b").blur());
  await act(() => Promise.resolve());
  fireEvent.click(button("Resolve b"));
  await act(() => new Promise((done) => setTimeout(done)));
  expect(screen.queryByRole("button")).toBeNull();
  expect(document.body).toHaveFocus();
});

it("is used wherever a press starts something in Crux Control", () => {
  const files = [
    ...["src/components/control", "src/components/admin", "src/components/os"],
    "src/pages",
  ].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx") && !file.includes(".test."))
      .filter((file) => folder !== "src/pages" || file.startsWith("Admin"))
      .map((file) => `${folder}/${file}`),
  );
  const running =
    /\bdisabled=\{[^}]*(?:isPending|isFetching|isSubmitting|isVerifying|isEnrolling|loading|saving)\b/;
  const own = (source: string) =>
    source
      .split(/<Button\b/)
      .slice(1)
      .map((rest) => rest.slice(0, rest.search(/\n\s*>|[^=]>/) + 1))
      .filter((tag) => running.test(tag));
  expect(
    own("<Button\n onClick={() => go()}\n disabled={q.isFetching}\n>"),
  ).toHaveLength(1);
  expect(own("<Button disabled={page === 0}>")).toEqual([]);
  expect(
    files.filter((file) => own(readFileSync(file, "utf8")).length > 0),
  ).toEqual([]);
});
