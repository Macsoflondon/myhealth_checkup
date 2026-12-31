import { forwardRef } from "react";
import type { AnchorHTMLAttributes } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Star } from "lucide-react";
import { CategoryPillDropdown } from "./CategoryPillDropdown";

vi.mock("@/lib/router-compat", () => ({
  useLocation: () => ({ pathname: "/", search: "", key: "initial" }),
  Link: forwardRef<
    HTMLAnchorElement,
    AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }
  >(({ to, ...props }, ref) => <a {...props} href={to} ref={ref} />),
}));
vi.mock("@/components/layout/wellness-category-visuals", () => ({
  wellnessCategoryVisuals: {},
}));

function setup() {
  render(
    <>
      <button>Before</button>
      <CategoryPillDropdown
        compact
        color="var(--brand-turquoise)"
        Icon={Star}
        item={{
          name: "Women's Health",
          path: "/tests/womens-health",
          hasDropdown: true,
          dropdownItems: [
            { name: "Hormones", path: "/hormones" },
            { name: "Fertility", path: "/fertility-tests" },
            { name: "View all tests", path: "/tests/womens-health" },
          ],
        }}
      />
      <button>After</button>
    </>,
  );
  const trigger = screen.getByRole("link", {
    name: /^Women's health$/,
  });
  act(() => trigger.focus());
  return { trigger, user: userEvent.setup() };
}

describe("category keyboard navigation", () => {
  it("Tab enters the portalled menu, progresses and Shift+Tab returns to its trigger", async () => {
    const { trigger, user } = setup();
    await user.tab();
    expect(screen.getByRole("menuitem", { name: "Hormones" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("menuitem", { name: "Fertility" })).toHaveFocus();
    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  it("ArrowDown enters first, all arrows move, and Home/End reach the boundaries", () => {
    const { trigger } = setup();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const first = screen.getByRole("menuitem", { name: "Hormones" });
    const second = screen.getByRole("menuitem", { name: "Fertility" });
    const last = screen.getByRole("menuitem", { name: "View all tests" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: "ArrowDown" });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "ArrowDown" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowUp" });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "ArrowLeft" });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: "End" });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "Home" });
    expect(first).toHaveFocus();
  });

  it("ArrowUp enters at the last link and Escape closes with focus restored", () => {
    const { trigger } = setup();
    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    const last = screen.getByRole("menuitem", { name: "View all tests" });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "Escape" });
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("Shift+Tab from the trigger leaves backwards without entering the menu", async () => {
    const { user } = setup();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "Before" })).toHaveFocus();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("Tab after the last item exits next to the trigger, not at the end of body", () => {
    const { trigger } = setup();
    const after = screen.getByRole("button", { name: "After" });
    // jsdom has no layout; visible tab stops need an explicit rectangle.
    vi.spyOn(after, "getClientRects").mockReturnValue({
      length: 1,
    } as DOMRectList);
    vi.spyOn(trigger, "getClientRects").mockReturnValue({
      length: 1,
    } as DOMRectList);
    fireEvent.keyDown(trigger, { key: "ArrowUp" });
    fireEvent.keyDown(
      screen.getByRole("menuitem", { name: "View all tests" }),
      { key: "Tab" },
    );
    expect(after).toHaveFocus();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("pointer leave does not close a menu while a link has keyboard focus", async () => {
    vi.useFakeTimers();
    try {
      const { trigger } = setup();
      fireEvent.keyDown(trigger, { key: "ArrowDown" });
      fireEvent.mouseLeave(screen.getByRole("menu"));
      await act(() => vi.advanceTimersByTime(150));
      expect(screen.getByRole("menuitem", { name: "Hormones" })).toHaveFocus();
    } finally {
      vi.useRealTimers();
    }
  });
});
