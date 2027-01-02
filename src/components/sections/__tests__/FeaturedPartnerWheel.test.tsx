import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeaturedKitFacts } from "@/services/featured-kits";

const { facts } = vi.hoisted(() => ({
  facts: { current: undefined as Record<string, unknown> | undefined },
}));
vi.mock("@/hooks/queries/use-featured-kits", () => ({
  useFeaturedKits: () => ({ data: facts.current }),
}));
vi.mock("@/lib/router-compat", () => ({
  Link: ({ to, ...props }: { to: string }) => <a href={to} {...props} />,
}));

import { TestProviders } from "@/test/test-providers";
import FeaturedPartnerWheel, {
  type FeaturedKit,
} from "../FeaturedPartnerWheel";

const fact = (id: string): FeaturedKitFacts => ({
  id,
  text: "£79.00",
  label: "At-home kit",
  others: [],
  turnaround: null,
  measures: "4 biomarkers",
  about: "The provider's words.",
});
const KITS: FeaturedKit[] = ["Zinc", "Allergy", "Heart"].map((name) => ({
  name,
  slug: name.toLowerCase(),
}));
const show = (kits: FeaturedKit[] | undefined = KITS) =>
  render(<FeaturedPartnerWheel kits={kits} />, { wrapper: TestProviders });
const kitNames = () =>
  screen
    .getAllByRole("button", { name: /^View details of/ })
    .map((b) => b.getAttribute("aria-label")?.replace("View details of ", ""));

beforeEach(() => {
  facts.current = Object.fromEntries(
    KITS.map((kit) => [kit.slug!, fact(kit.slug!)]),
  );
});
afterEach(cleanup);

describe("the strip of kits", () => {
  it("lists the kits A to Z, whatever order they arrive in", () => {
    show();
    expect(kitNames()).toEqual(["Allergy", "Heart", "Zinc"]);
    expect(screen.getByText(/A to Z order/)).toBeInTheDocument();
  });

  it("keeps the built-in kits in that order too", () => {
    facts.current = undefined;
    show([]);
    const names = kitNames();
    expect(names).toHaveLength(10);
    expect(names).toEqual(
      [...names].sort((a, b) => a!.localeCompare(b!, "en-GB")),
    );
  });

  it("leaves out a kit with no listed test, and goes when none is listed", () => {
    facts.current = { heart: fact("heart") };
    show();
    expect(kitNames()).toEqual(["Heart"]);
    cleanup();
    facts.current = {};
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });

  it("suggests no paid or ranked place, and repeats no slogan", () => {
    const { container } = show();
    container.querySelector("style")?.remove();
    expect(container.textContent).not.toMatch(
      /of the month|sponsored|high-quality|affordable|convenient|know more|live better|\d%/i,
    );
    // The owner kept the section's name on 02/01/2027, and /how-we-rank says
    // what it is: chosen by hand, not paid for, no part in any order.
    expect(screen.getByText("Featured Partner")).toBeInTheDocument();
    const ranking = readFileSync(
      "src/components/compliance/HowWeRank.tsx",
      "utf8",
    );
    expect(ranking).toContain("Featured Partner section");
    expect(ranking).toContain("it does not pay for the section");
    expect(
      screen.getByRole("heading", { name: "Tests from Goodbody Clinic" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("shows the kits in the server's HTML, before any script", () => {
    const html = renderToString(
      <TestProviders>
        <FeaturedPartnerWheel kits={KITS} />
      </TestProviders>,
    );
    const page = document.createElement("div");
    page.innerHTML = html;
    const kits = [
      ...page.querySelectorAll<HTMLElement>("button[aria-label^=View]"),
    ];
    expect(kits.map((kit) => Number(kit.style.opacity))).toEqual([1, 1, 1]);
  });
});

describe("the strip from the keyboard", () => {
  it("is reached with Tab, opened with Enter and left with Escape", async () => {
    const user = userEvent.setup();
    show();
    await user.tab();
    const kit = screen.getByRole("button", { name: "View details of Allergy" });
    expect(kit).toHaveFocus();
    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Allergy" });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(dialog).toHaveTextContent("The provider's words.");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(kit).toHaveFocus());
  });

  it("turns with its two buttons", () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) =>
      frames.push(run),
    );
    const observer = window.IntersectionObserver;
    // The strip is on screen.
    window.IntersectionObserver = class {
      constructor(private report: IntersectionObserverCallback) {}
      observe() {
        this.report(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          this as unknown as IntersectionObserver,
        );
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver;
    show();
    let now = performance.now();
    const settle = () => {
      for (let i = 0; i < 120; i++) frames.shift()?.((now += 16));
    };
    const centred = () =>
      screen
        .getAllByRole("button", { name: /^View details of/ })
        .find((b) => b.style.transform.startsWith("translate(0.00px"))
        ?.getAttribute("aria-label");
    expect(centred()).toBe("View details of Allergy");
    fireEvent.click(screen.getByRole("button", { name: "Next kit" }));
    settle();
    expect(centred()).toBe("View details of Heart");
    fireEvent.click(screen.getByRole("button", { name: "Previous kit" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous kit" }));
    settle();
    expect(centred()).toBe("View details of Zinc");
    window.IntersectionObserver = observer;
    vi.restoreAllMocks();
  });
});

describe("the strip with a pointer", () => {
  const kit = () =>
    screen.getByRole("button", { name: "View details of Heart" });

  it("lets go when the browser takes a touch over to scroll the page", () => {
    show();
    const turned = () => kit().style.transform;
    const start = turned();
    // jsdom has no PointerEvent, so a mouse event carries the position.
    const at = (type: string, clientX: number) =>
      new MouseEvent(type, { clientX, bubbles: true, cancelable: true });
    fireEvent(kit(), at("pointerdown", 200));
    fireEvent(window, at("pointercancel", 200));
    // The next touch is somewhere else on the page.
    fireEvent(window, at("pointermove", 20));
    expect(turned()).toBe(start);
    // A drag still turns it.
    fireEvent(kit(), at("pointerdown", 200));
    fireEvent(window, at("pointermove", 20));
    expect(turned()).not.toBe(start);
    expect(turned()).not.toContain("NaN");
    fireEvent.pointerUp(window);
  });

  it("says when a kit's price is not loaded", async () => {
    facts.current = undefined;
    show();
    fireEvent.click(kit(), { detail: 0 });
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "Price not loaded",
    );
  });

  it("opens on a press", () => {
    show();
    fireEvent.pointerDown(kit(), { clientX: 10 });
    fireEvent.pointerUp(window, { clientX: 10 });
    fireEvent.click(kit(), { detail: 1 });
    expect(screen.getByRole("dialog", { name: "Heart" })).toBeInTheDocument();
  });

  it("does not open at the end of a drag, and a key still opens it after", () => {
    show();
    // jsdom has no PointerEvent, so a mouse event carries the position.
    fireEvent(
      kit(),
      new MouseEvent("pointerdown", { clientX: 10, bubbles: true }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 90, cancelable: true }),
    );
    fireEvent.pointerUp(window, { clientX: 90 });
    fireEvent.click(kit(), { detail: 1 });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(kit(), { detail: 0 });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
