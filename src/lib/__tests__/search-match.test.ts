import { expect, it } from "vitest";
import { inMatchOrder, type SearchMatch } from "@/lib/search-match";

it("a sold-out test moved to the end goes back to the end of its own group", () => {
  const row = (id: string, match?: SearchMatch) => ({ id, match });
  const rows = [
    row("named", "name"),
    row("panel", "measures"),
    row("sold", "name"),
  ];
  const ids = (list: typeof rows) =>
    inMatchOrder(list, (r) => r.match).map(({ id }) => id);
  expect(ids(rows)).toEqual(["named", "sold", "panel"]);
  // A list nobody searched keeps its order.
  expect(ids([row("b"), row("a")])).toEqual(["b", "a"]);
});
