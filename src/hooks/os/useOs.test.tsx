import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const address = vi.hoisted(() => ({ query: "" }));
vi.mock("@/lib/router-compat", () => ({
  useSearchParams: () => [
    new URLSearchParams(address.query),
    (next: (p: URLSearchParams) => URLSearchParams) => {
      address.query = next(new URLSearchParams(address.query)).toString();
    },
  ],
}));

import { useOsRange } from "./useOs";

function Page() {
  const [range, setRange] = useOsRange();
  return <button onClick={() => setRange("90d")}>{range}</button>;
}
const open = (query: string) => {
  address.query = query;
  const { unmount } = render(<Page />);
  const shown = screen.getByRole("button").textContent;
  return { shown, unmount };
};

describe("the dashboard range", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("keeps the range of a link for the next section", () => {
    const link = open("range=7d");
    expect(link.shown).toBe("7d");
    link.unmount();
    expect(open("").shown).toBe("7d");
  });

  it("keeps a picked range, and ignores one that does not exist", () => {
    const picked = open("");
    expect(picked.shown).toBe("28d");
    fireEvent.click(screen.getByRole("button"));
    picked.unmount();
    const odd = open("range=5y");
    expect(odd.shown).toBe("90d");
    odd.unmount();
    expect(open("").shown).toBe("90d");
  });
});
