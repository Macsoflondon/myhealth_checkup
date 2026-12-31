import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Navigate, useLocation, useSearchParams } from "@/lib/router-compat";

let set: ReturnType<typeof useSearchParams>[1];

function Shown() {
  const [params, setParams] = useSearchParams();
  const { search } = useLocation();
  set = setParams;
  return (
    <>
      <p data-testid="q">{params.get("q")}</p>
      <p data-testid="from-location">{new URLSearchParams(search).get("q")}</p>
      <p data-testid="search">{search}</p>
    </>
  );
}
function Moves() {
  return <Navigate to={`/shown${useLocation().search}`} replace />;
}

async function open(address: string) {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/shown",
        component: Shown,
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/moves",
        component: Moves,
      }),
    ]),
    history: createMemoryHistory({ initialEntries: [address] }),
  });
  render(<RouterProvider router={router} />);
  await screen.findByTestId("q");
}
const text = (id: string) => screen.getByTestId(id).textContent;

describe("router-compat addresses", () => {
  it("gives the query with one question mark, so it can be read again", async () => {
    await open("/shown?q=thyroid");
    expect(text("search")).toBe("?q=thyroid");
    expect(text("from-location")).toBe("thyroid");
  });

  it("carries the query over a redirect", async () => {
    await open("/moves?q=results");
    expect(text("q")).toBe("results");
  });

  it.each(["25", "true", "null", "vitamin d", "a+b & c", '"25"', "{x}"])(
    "reads back the words that were written: %s",
    async (words) => {
      await open("/shown");
      await act(async () => {
        set({ q: words });
        await new Promise((done) => setTimeout(done, 20));
      });
      expect(text("q")).toBe(words);
      // A second change keeps them.
      await act(async () => {
        set((prev) => prev);
        await new Promise((done) => setTimeout(done, 20));
      });
      expect(text("q")).toBe(words);
    },
  );
});
