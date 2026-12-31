import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Heart } from "lucide-react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/router-compat", async () => {
  const { forwardRef } = await import("react");
  return {
    useLocation: () => ({ pathname: "/", search: "", key: "k" }),
    Link: forwardRef<HTMLAnchorElement, { to: string }>(
      ({ to, ...props }, ref) => <a ref={ref} href={to} {...props} />,
    ),
  };
});

import { CategoryPillDropdown } from "./CategoryPillDropdown";

afterEach(cleanup);

const item = (name: string) => ({
  name,
  path: `/${name}`,
  hasDropdown: true,
  dropdownItems: [
    { name: "First", path: `/${name}/first` },
    { name: "Second", path: `/${name}/second` },
    { name: `View all ${name}`, path: `/${name}` },
  ],
});
const show = () => {
  render(
    <>
      {["Heart", "Thyroid"].map((name) => (
        <CategoryPillDropdown
          key={name}
          item={item(name)}
          color="#000"
          Icon={Heart}
          dense
        />
      ))}
    </>,
  );
  return userEvent.setup();
};
const button = (name = "Heart") =>
  screen.getByRole("button", { name: `Show ${name} subcategories` });
const panel = () =>
  screen.queryByRole("group", { name: "Heart subcategories" });
const link = (name: string) => screen.getByRole("link", { name });

describe("a category menu from the keyboard", () => {
  it("does not promise a menu it does not work as", () => {
    show();
    fireEvent.mouseEnter(link("Heart").parentElement!);
    expect(panel()).toBeInTheDocument();
    expect(document.querySelector("[role^=menu], [aria-haspopup]")).toBeNull();
  });

  it.each(["{Enter}", " ", "{ArrowDown}"])(
    "opens with %s and puts the focus on the first link",
    async (key) => {
      const user = show();
      await user.tab();
      expect(link("Heart")).toHaveFocus();
      expect(panel()).toBeNull();
      await user.tab();
      expect(button()).toHaveFocus();
      expect(button()).toHaveAttribute("aria-expanded", "false");
      await user.keyboard(key);
      expect(button()).toHaveAttribute("aria-expanded", "true");
      expect(button()).toHaveAttribute("aria-controls", panel()!.id);
      expect(link("First")).toHaveFocus();
    },
  );

  it("moves with the arrows, Home and End, and stays open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = show();
    button().focus();
    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(link("Second")).toHaveFocus();
    await user.keyboard("{End}");
    expect(link("View all Heart")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(link("First")).toHaveFocus();
    await user.keyboard("{ArrowUp}{Home}");
    expect(link("First")).toHaveFocus();
    vi.advanceTimersByTime(500);
    expect(panel()).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("gives the focus back on Escape, and on Tab out of either end", async () => {
    const user = show();
    button().focus();
    await user.keyboard("{ArrowDown}{Escape}");
    expect(panel()).toBeNull();
    expect(button()).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    await user.tab({ shift: true });
    expect(button()).toHaveFocus();
    await user.keyboard("{ArrowDown}{End}");
    await user.tab();
    expect(panel()).toBeNull();
    expect(button()).toHaveFocus();
    await user.tab();
    // On to the next pill, not to the end of the document.
    expect(link("Thyroid")).toHaveFocus();
  });
});
