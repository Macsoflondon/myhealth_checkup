// The two pages behind the links in a newsletter email are rendered on the
// server like every other page. There is no window there and no address bar,
// so loading the modules and the first render must need neither.
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke } },
}));

/** Loads the modules afresh and renders with no browser globals, as the server does. */
async function onTheServer<T>(work: () => Promise<T>): Promise<T> {
  vi.resetModules();
  vi.stubGlobal("window", undefined);
  vi.stubGlobal("document", undefined);
  try {
    return await work();
  } finally {
    vi.unstubAllGlobals();
  }
}

afterEach(() => vi.unstubAllGlobals());

describe("the newsletter link pages on the server", () => {
  it("load and render without a browser, with the button off until the link is read", async () => {
    await onTheServer(async () => {
      expect(typeof window).toBe("undefined");
      const { NewsletterLinkAction } = await import("./NewsletterLinkAction");
      for (const [action, sentence, button] of [
        [
          "confirm",
          "Press the button to get our emails about new tests and providers.",
          "Confirm subscription",
        ],
        [
          "unsubscribe",
          "Press the button to stop our emails about new tests and providers.",
          "Unsubscribe",
        ],
      ] as const) {
        const html = renderToString(<NewsletterLinkAction action={action} />);
        expect(html).toContain(sentence);
        expect(html).toMatch(
          new RegExp(`<button[^>]*disabled=""[^>]*>${button}</button>`),
        );
      }
    });
    expect(invoke).not.toHaveBeenCalled();
  });

  it("are not indexed, and name their own address", async () => {
    const routes = await onTheServer(async () => [
      [
        (await import("@/routes/newsletter.confirm")).Route,
        "/newsletter/confirm",
      ] as const,
      [
        (await import("@/routes/newsletter.unsubscribe")).Route,
        "/newsletter/unsubscribe",
      ] as const,
    ]);
    for (const [route, path] of routes) {
      const head = route.options.head!({} as never) as {
        meta: Array<Record<string, string>>;
        links: Array<Record<string, string>>;
      };
      expect(head.meta).toContainEqual({
        name: "robots",
        content: "noindex, follow",
      });
      expect(head.links).toEqual([
        { rel: "canonical", href: `https://myhealthcheckup.co.uk${path}` },
      ]);
      const title = head.meta.find((entry) => "title" in entry)?.["title"];
      expect(title).toMatch(/ \| YourHealth Checkup$/);
    }
  });
});
