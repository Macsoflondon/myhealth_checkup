import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SeoStatusDashboard } from "../SeoStatusDashboard";

const PAGES = ["/", "/a", "/b", "/c", "/d", "/e", "/f", "/g"];
const sitemap = PAGES.map(
  (page) => `<loc>https://myhealthcheckup.co.uk${page}</loc>`,
).join("");
const signals: AbortSignal[] = [];
let page: (path: string) => Promise<Response>;

beforeEach(() => {
  signals.length = 0;
  page = async () => new Response("page");
  vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
    if (path === "/sitemap.xml") return new Response(sitemap);
    if (path === "/robots.txt")
      return new Response("User-agent: A\nUser-agent: B\nDisallow: /admin");
    signals.push(init.signal!);
    return await page(path);
  });
});
afterEach(() => vi.unstubAllGlobals());

async function start() {
  const view = render(<SeoStatusDashboard />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Check all 8 pages" }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "Check pages" }));
  return view;
}

describe("SEO status tab", () => {
  it("drops the pages on their way when the admin leaves", async () => {
    page = () => new Promise(() => {});
    const { unmount } = await start();
    await waitFor(() => expect(signals).toHaveLength(6));
    expect(signals.every((signal) => !signal.aborted)).toBe(true);
    unmount();
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(signals).toHaveLength(6);
  });

  it("puts each result in words, and names the host it checked", async () => {
    page = async (path) =>
      path === "/a"
        ? new Response("x", { headers: { "x-mhc-degraded": "1" } })
        : path === "/b"
          ? new Response("x", { status: 404 })
          : new Response("x");
    await start();
    expect(
      await screen.findByText("1 opened without data"),
    ).toBeInTheDocument();
    expect(await screen.findAllByText("Fine")).toHaveLength(6);
    expect(screen.getByText("Needs a look")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.queryByText(/gave no answer/)).toBeNull();
    expect(screen.getByText(window.location.origin)).toBeInTheDocument();
    expect(
      screen.getByRole("columnheader", { name: "Result" }),
    ).toBeInTheDocument();
  });

  it("says a file could not be read, and prints no error page", async () => {
    vi.stubGlobal("fetch", async (path: string) =>
      path === "/sitemap.xml"
        ? new Response("<html>Bad gateway</html>", { status: 502 })
        : Promise.reject(new TypeError("Failed to fetch")),
    );
    render(<SeoStatusDashboard />);
    expect(
      await screen.findByText(
        "The sitemap could not be read: the site answered 502.",
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/robots\.txt could not be read: no answer came/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/html|HTTP 0/)).toBeNull();
  });

  it("does not call a page in the sitemap's place fine, nor keep an old list beside an error", async () => {
    let answer = () => new Response(sitemap);
    vi.stubGlobal("fetch", async (path: string) =>
      path === "/sitemap.xml" ? answer() : new Response("User-agent: A"),
    );
    render(<SeoStatusDashboard />);
    expect(await screen.findByText(/URLs published to/)).toBeInTheDocument();
    answer = () => new Response("<html><title>Home</title></html>");
    fireEvent.click(screen.getByRole("button", { name: "Reload" }));
    expect(
      await screen.findByText("The sitemap answered, but it lists no page."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/URLs published to/)).toBeNull();
  });

  it("shows agents that share rules as one group", async () => {
    render(<SeoStatusDashboard />);
    expect(await screen.findByText("User-agent: A")).toBeInTheDocument();
    expect(screen.getByText("User-agent: B")).toBeInTheDocument();
    expect(screen.getAllByText("Disallow: /admin")).toHaveLength(1);
  });
});
