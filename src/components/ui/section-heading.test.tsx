import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SectionHeading } from "./section-heading";

describe("SectionHeading", () => {
  it("keeps a space between its two parts", () => {
    // The home page read "Take control ofyour health today".
    render(
      <SectionHeading title="Take control of" gradientText="your health" />,
    );
    expect(screen.getByRole("heading").textContent).toBe(
      "Take control of your health",
    );
  });
});
