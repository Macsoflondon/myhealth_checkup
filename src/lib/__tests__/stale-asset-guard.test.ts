import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearStaleAssetRetries,
  installStaleAssetGuard,
  isAssetUrl,
} from "../stale-asset-guard";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("stale-asset-guard", () => {
  let replace: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    clearStaleAssetRetries();
    replace = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { href: "http://localhost/", origin: "http://localhost", replace },
    });
  });

  it("recognises same-origin asset URLs only", () => {
    expect(isAssetUrl("http://localhost/assets/hero-a1b2.avif")).toBe(true);
    expect(isAssetUrl("/@imagetools/abc123")).toBe(true);
    expect(isAssetUrl("http://cdn.example.com/x.png")).toBe(false);
    expect(isAssetUrl("/compare")).toBe(false);
  });

  it("reloads once with a cache-busting marker when an asset is gone", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 404 }));
    const teardown = installStaleAssetGuard();

    const img = document.createElement("img");
    img.src = "http://localhost/assets/hero-a1b2.avif";
    document.body.appendChild(img);
    img.dispatchEvent(new Event("error"));
    await flush();

    expect(replace).toHaveBeenCalledTimes(1);
    expect(replace.mock.calls[0][0]).toContain("__assets=");

    // Budget is spent: a second failure must not loop.
    img.dispatchEvent(new Event("error"));
    await flush();
    expect(replace).toHaveBeenCalledTimes(1);
    teardown();
  });

  it("never reloads twice for the same missing asset, even after the budget is released", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 404 }));
    const teardown = installStaleAssetGuard();

    const img = document.createElement("img");
    img.src = "http://localhost/assets/gone-for-good.webp?v=1";
    document.body.appendChild(img);
    img.dispatchEvent(new Event("error"));
    await flush();
    expect(replace).toHaveBeenCalledTimes(1);

    // The reloaded page rendered, so the budget is released, as the guard
    // does five seconds into a load that needed no recovery.
    clearStaleAssetRetries();
    img.src = "http://localhost/assets/gone-for-good.webp?v=2";
    img.dispatchEvent(new Event("error"));
    await flush();
    expect(replace).toHaveBeenCalledTimes(1);

    // A different missing asset, such as a chunk from a new deploy, still
    // gets its one reload.
    const other = document.createElement("img");
    other.src = "http://localhost/assets/chunk-c3d4.js";
    document.body.appendChild(other);
    other.dispatchEvent(new Event("error"));
    await flush();
    expect(replace).toHaveBeenCalledTimes(2);
    teardown();
  });

  it("ignores assets that still resolve", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ status: 200 }));
    const teardown = installStaleAssetGuard();

    const img = document.createElement("img");
    img.src = "http://localhost/assets/hero-a1b2.avif";
    document.body.appendChild(img);
    img.dispatchEvent(new Event("error"));
    await flush();

    expect(replace).not.toHaveBeenCalled();
    teardown();
  });
});
