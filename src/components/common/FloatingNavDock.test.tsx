import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { page } = vi.hoisted(() => ({ page: { pathname: "/" } }));
vi.mock("@/lib/router-compat", () => ({
  useLocation: () => page,
  useNavigate: () => vi.fn(),
  Link: ({ to, ...props }: { to: string }) => <a href={to} {...props} />,
}));

import FloatingNavDock from "./FloatingNavDock";

const scrollTo = (y: number) => {
  Object.defineProperty(window, "scrollY", { value: y, configurable: true });
  fireEvent.scroll(window);
};
afterEach(() => {
  cleanup();
  scrollTo(0);
});

describe.each(["/", "/tests/thyroid"])("the dock on %s", (pathname) => {
  it("keeps Back to top out of the tab order until it shows", () => {
    page.pathname = pathname;
    const { container } = render(<FloatingNavDock />);
    const button = container.querySelector("[aria-label='Back to top']")!;
    expect(button.closest("[inert]")).not.toBeNull();
    scrollTo(500);
    expect(button.closest("[inert]")).toBeNull();
    scrollTo(0);
    expect(button.closest("[inert]")).not.toBeNull();
  });

  it("stands above the comparison tray, not over its button", () => {
    page.pathname = pathname;
    const { container } = render(<FloatingNavDock />);
    expect(container.firstElementChild!.className).toContain(
      "var(--compare-tray-h,0px)",
    );
  });
});
