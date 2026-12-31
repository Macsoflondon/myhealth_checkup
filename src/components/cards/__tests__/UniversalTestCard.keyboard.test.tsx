import "@testing-library/jest-dom/vitest";
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { TestProviders } from "@/test/test-providers";
import {
  UniversalTestCard,
  type UniversalTestData,
} from "../UniversalTestCard";

afterEach(cleanup);

const card = (over: Partial<UniversalTestData> = {}): UniversalTestData => ({
  id: "0b9f6a1e-5c0d-4d2e-9a43-0f2d0c7a9b11",
  provider_id: "medichecks",
  test_name: "Ferritin Blood Test",
  price: 39,
  collection_routes: null,
  url: "https://www.medichecks.com/ferritin",
  ...over,
});
const show = (over?: Partial<UniversalTestData>) =>
  render(
    <>
      <button type="button">Before</button>
      <UniversalTestCard test={card(over)} />
    </>,
    { wrapper: TestProviders },
  );

const CONTROL = "a[href], button, input, select, textarea, summary, [tabindex]";
/** Controls whose ancestor is a control or takes a control's role. */
const nested = (root: ParentNode) =>
  [...root.querySelectorAll(CONTROL)].filter((el) =>
    el.parentElement?.closest(
      "a[href], button, [role=button], [role=link], [role=menuitem]",
    ),
  );

describe("the card for a keyboard and a screen reader", () => {
  it("holds its controls side by side, none inside another", () => {
    const { container } = show();
    expect(nested(container)).toEqual([]);
    const article = screen.getByRole("article", { name: "Ferritin" });
    expect(article).not.toHaveAttribute("tabindex");
    for (const [role, name] of [
      ["link", "View details of Ferritin Blood Test"],
      ["button", "Add to compare"],
      ["button", "Book Ferritin Blood Test"],
    ] as const)
      expect(within(article).getByRole(role, { name })).toBeInTheDocument();
  });

  it("reads the name, provider and price once", () => {
    const { container } = show();
    const read = container.cloneNode(true) as HTMLElement;
    read.querySelectorAll("[aria-hidden=true]").forEach((el) => el.remove());
    for (const text of ["£39.00", "Ferritin"])
      expect(read.textContent?.split(text)).toHaveLength(2);
  });

  it("names the button by the word on it", () => {
    show({ url: null });
    const enquire = screen.getByRole("button", {
      name: "Enquire about Ferritin Blood Test",
    });
    expect(enquire).toHaveTextContent("Enquire");
    expect(screen.queryByRole("button", { name: /^Book/ })).toBeNull();
  });
});

describe("the details dialog", () => {
  const open = async () => {
    const user = userEvent.setup();
    show();
    screen.getByRole("link", { name: /^View details/ }).focus();
    await user.keyboard("{Enter}");
    return { user, dialog: await screen.findByRole("dialog") };
  };

  it("is named by the test, takes the focus and keeps it", async () => {
    const { user, dialog } = await open();
    expect(dialog).toHaveAccessibleName("Ferritin Blood Test");
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    for (let i = 0; i < 12; i++) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    await user.tab({ shift: true });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    expect(nested(dialog)).toEqual([]);
  });

  it("hides the page behind it, and sits in the accessibility boundary", async () => {
    const { dialog } = await open();
    expect(screen.queryByRole("button", { name: "Before" })).toBeNull();
    expect(dialog.closest(".public-accessibility")).not.toBeNull();
  });

  it("gives the focus back when it closes", async () => {
    const { user } = await open();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /^View details/ })).toHaveFocus(),
    );
  });

  it("gives the focus to the card's link when a press opened it", async () => {
    const user = userEvent.setup();
    show();
    await user.click(screen.getAllByText("Ferritin")[0]!);
    await screen.findByRole("dialog");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() =>
      expect(screen.getByRole("link", { name: /^View details/ })).toHaveFocus(),
    );
  });
});
