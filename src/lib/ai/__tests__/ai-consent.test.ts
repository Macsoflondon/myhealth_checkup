import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AiConsentRequiredError,
  aiToolFetch,
  endAiConsent,
  endAiConsentOnLeaving,
  hasAiConsent,
  setAiConsent,
} from "../ai-consent";
import { invokeAiTool } from "../invoke-ai-tool";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { functions: { invoke } },
}));

const fetched = vi.fn();
beforeEach(() => {
  invoke.mockReset().mockResolvedValue({ data: {}, error: null });
  fetched.mockReset().mockResolvedValue(new Response("ok"));
  vi.stubGlobal("fetch", fetched);
});
afterEach(() => {
  endAiConsent();
  vi.unstubAllGlobals();
});

describe("a request to an AI tool", () => {
  it("sends nothing before the visitor agrees, once after, and none after they stop", async () => {
    const ask = () => invokeAiTool("ai-human-context", { body: {} });
    await expect(ask()).rejects.toBeInstanceOf(AiConsentRequiredError);
    expect(invoke).not.toHaveBeenCalled();
    setAiConsent("anthropic", true);
    await ask();
    expect(invoke).toHaveBeenCalledExactlyOnceWith("ai-human-context", {
      body: {},
    });
    setAiConsent("anthropic", false);
    await expect(ask()).rejects.toThrow("Tick the box to agree");
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it("checks at each fetch, not when the fetch is made", async () => {
    const send = aiToolFetch("anthropic");
    await expect(send("/x")).rejects.toBeInstanceOf(AiConsentRequiredError);
    expect(fetched).not.toHaveBeenCalled();
    setAiConsent("anthropic", true);
    await send("/x");
    expect(fetched).toHaveBeenCalledTimes(1);
    endAiConsent();
    await expect(send("/x")).rejects.toBeInstanceOf(AiConsentRequiredError);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("does not take agreement to one company for agreement to another", async () => {
    setAiConsent("anthropic", true);
    await expect(
      invokeAiTool("blood-test-analysis", { body: {} }),
    ).rejects.toBeInstanceOf(AiConsentRequiredError);
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe("leaving the page", () => {
  const makeRouter = async () => {
    const root = createRootRoute();
    const router = createRouter({
      routeTree: root.addChildren([
        createRoute({ getParentRoute: () => root, path: "/a" }),
        createRoute({ getParentRoute: () => root, path: "/b" }),
      ]),
      history: createMemoryHistory({ initialEntries: ["/a"] }),
    });
    endAiConsentOnLeaving(router);
    await router.load();
    return router;
  };

  it("ends the agreement on another page, and keeps it on the same one", async () => {
    const router = await makeRouter();
    setAiConsent("anthropic", true);
    router.history.push("/a?sort=price#top");
    await router.load();
    expect(hasAiConsent("anthropic")).toBe(true);
    router.history.push("/b");
    await router.load();
    expect(hasAiConsent("anthropic")).toBe(false);
  });

  it("ends it when the browser leaves the site", async () => {
    await makeRouter();
    setAiConsent("google", true);
    window.dispatchEvent(new Event("pagehide"));
    expect(hasAiConsent("google")).toBe(false);
  });
});
