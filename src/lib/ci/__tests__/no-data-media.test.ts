import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { buildContentSecurityPolicy } from "@/lib/security-headers";

/**
 * The security policy lets sound and video load from this site, from blob:
 * addresses and from Supabase storage. A data: address is not on that list, so
 * the browser blocks it and reports a violation, and each report opens a
 * security incident. The Clinical safety tab did this on every visit with an
 * <audio> element that held its sound as a data: address (fixed 29/12/2026).
 */
const ROOT = join(process.cwd(), "src");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory())
      return name === "__tests__" ? [] : files(path);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)
      ? [path]
      : [];
  });
}

describe("sound and video sources", () => {
  it("no file holds sound or video as a data: address", () => {
    const found = files(ROOT)
      .filter((path) => /data:(audio|video)\//.test(readFileSync(path, "utf8")))
      .map((path) => relative(ROOT, path));
    expect(found).toEqual([]);
  });

  it("the policy still allows no data: media, on public and admin pages", () => {
    for (const pathname of ["/", "/control/clinical-safety"]) {
      const policy = buildContentSecurityPolicy(
        "myhealthcheckup.co.uk",
        pathname,
      );
      const media = policy
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith("media-src"));
      expect(media).toBeDefined();
      expect(media).not.toContain("data:");
    }
  });
});
