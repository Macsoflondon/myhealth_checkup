import "@testing-library/jest-dom/vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/router-compat", () => ({
  useLocation: () => ({ pathname: "/", search: "", key: "k" }),
  Link: ({ to, ...props }: { to: string }) => <a href={to} {...props} />,
}));
vi.mock("@/components/header/LanguageSwitcher", () => ({
  LanguageAccordion: () => null,
}));

import BrowseByCategoryBar from "@/components/layout/BrowseByCategoryBar";
import TestCategoryTicker from "../TestCategoryTicker";

type Report = (entry: Partial<IntersectionObserverEntry>) => void;
let reports: { target: Element; report: Report }[];
const original = window.IntersectionObserver;

beforeEach(() => {
  reports = [];
  window.IntersectionObserver = class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe(target: Element) {
      reports.push({
        target,
        report: (entry) =>
          act(() =>
            this.callback(
              [entry as IntersectionObserverEntry],
              this as unknown as IntersectionObserver,
            ),
          ),
      });
    }
    unobserve() {}
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
});
afterEach(() => {
  cleanup();
  window.IntersectionObserver = original;
  vi.restoreAllMocks();
});
const strip = () =>
  document.querySelector<HTMLElement>(".performance-marquee")!;

describe("the category strip", () => {
  it("asks for no animation frame, on screen or off it", () => {
    const frame = vi.spyOn(window, "requestAnimationFrame");
    render(<TestCategoryTicker variant="inline" />);
    expect(strip()).toHaveAttribute("data-active", "false");
    reports[0]!.report({ isIntersecting: true });
    expect(strip()).toHaveAttribute("data-active", "true");
    reports[0]!.report({ isIntersecting: false });
    expect(strip()).toHaveAttribute("data-active", "false");
    expect(frame).not.toHaveBeenCalled();
  });

  it("is read once", () => {
    render(<TestCategoryTicker variant="inline" />);
    const read = strip().cloneNode(true) as HTMLElement;
    read.querySelectorAll("[aria-hidden=true]").forEach((el) => el.remove());
    expect(read.textContent?.match(/Heart Health/g)).toHaveLength(1);
    expect(read.children).toHaveLength(13);
  });

  it("can be paused", () => {
    render(<TestCategoryTicker variant="inline" />);
    reports[0]!.report({ isIntersecting: true });
    fireEvent.click(
      screen.getByRole("button", { name: "Pause the category strip" }),
    );
    expect(strip()).toHaveAttribute("data-active", "false");
    fireEvent.click(
      screen.getByRole("button", { name: "Move the category strip" }),
    );
    expect(strip()).toHaveAttribute("data-active", "true");
  });

  it("has its floating copy only while the floating bar shows", () => {
    render(<BrowseByCategoryBar />);
    const strips = () => document.querySelectorAll(".performance-marquee");
    expect(strips()).toHaveLength(1);
    const bar = reports.find(
      ({ target }) => target.getAttribute("data-testid") === "brand-bar",
    )!;
    const boundingClientRect = { bottom: -10 } as DOMRectReadOnly;
    bar.report({ isIntersecting: false, boundingClientRect });
    expect(strips()).toHaveLength(2);
    bar.report({ isIntersecting: true, boundingClientRect });
    expect(strips()).toHaveLength(1);
  });
});
