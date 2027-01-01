import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  LAUNCHER_PAGE_CLEARANCE,
  LAUNCHER_POSITION,
} from "@/components/assistant/site-assistant";

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: vi.fn() }),
}));
import { CatalogueRouteError } from "./catalogue-route-status";

const css = readFileSync("src/styles.css", "utf8");

// Each of these was seen in a browser on 01/01/2027.
describe("what stands around a page", () => {
  it("a page whose loader failed can be read and left", () => {
    render(<CatalogueRouteError />);
    // The body is navy, and so was this page's text.
    expect(screen.getByRole("main").className).toContain("bg-white");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/");
  });

  it("the assistant's button stands on the comparison tray, not on its Compare button", () => {
    const bottoms = LAUNCHER_POSITION.split(" ").filter((name) =>
      name.includes("bottom-"),
    );
    expect(bottoms).toHaveLength(2);
    for (const name of bottoms) expect(name).toContain("--compare-tray-h");
  });

  it("the page's end clears both the tray and the assistant's button", () => {
    const padding = /\nbody \{\s*padding-bottom: ([^;]+);/.exec(css)?.[1];
    expect(padding).toContain("--compare-tray-h");
    expect(padding).toContain("--launcher-h");
    expect(LAUNCHER_PAGE_CLEARANCE).toContain("--launcher-h:");
  });

  it("a box that scrolls sideways keeps its hidden text inside", () => {
    expect(css).toMatch(
      /@layer base \{\s*\.overflow-x-auto,\s*\.overflow-auto \{\s*position: relative;/,
    );
  });
});
