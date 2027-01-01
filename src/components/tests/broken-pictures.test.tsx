import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TestCardImage } from "./test-card-image";
import { TestImageGallery } from "./TestImageGallery";

const KIT = "https://www.clinilabs.co.uk/kit.png";
const BACK = "https://www.clinilabs.co.uk/back.png";
const gallery = (images: string[]) => (
  <TestImageGallery images={images} testName="Iron" providerName="Clinilabs" />
);
const pictures = () =>
  [...document.querySelectorAll("img")].map((img) => img.getAttribute("src"));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("a picture that cannot be loaded", () => {
  it("is left out of the test page, and the other one is shown", () => {
    render(gallery([KIT, BACK]));
    fireEvent.error(screen.getByAltText("Iron by Clinilabs, product box"));
    expect(pictures()).toHaveLength(1);
    expect(pictures()[0]).toContain("back.png");
    screen.getByAltText("Iron by Clinilabs, biomarker groups included");
    fireEvent.error(document.querySelector("img")!);
    expect(pictures()).toEqual([]);
  });

  it.each([
    [
      "a card",
      <TestCardImage
        key="c"
        imageUrl={KIT}
        testName="Iron"
        providerName="Clinilabs"
        priority
      />,
    ],
    ["the test page", gallery([KIT])],
  ])(
    "is seen on %s when it failed before the scripts ran",
    async (_n, page) => {
      const box = document.createElement("div");
      box.innerHTML = renderToString(page);
      document.body.append(box);
      expect(pictures()).toHaveLength(1);
      // The browser has tried it and holds no picture.
      vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(
        true,
      );
      await act(async () => {
        render(page, { container: box, hydrate: true });
      });
      expect(pictures()).toEqual([]);
    },
  );

  it("is not decided for a picture that waits for the visitor to come near", () => {
    vi.spyOn(HTMLImageElement.prototype, "complete", "get").mockReturnValue(
      true,
    );
    Object.defineProperty(HTMLImageElement.prototype, "loading", {
      configurable: true,
      get() {
        return (this as HTMLImageElement).getAttribute("loading") ?? "eager";
      },
    });
    render(
      <TestCardImage imageUrl={KIT} testName="Iron" providerName="Clinilabs" />,
    );
    expect(pictures()).toHaveLength(1);
  });
});
