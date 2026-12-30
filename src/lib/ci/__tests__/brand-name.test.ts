import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { withBrand } from "@/lib/seo/route-head";

// Split so this file does not match its own search.
const RETIRED_NAME = new RegExp(["my ?health", "checkup"].join("\\s+"), "i");

const publicFiles = execFileSync(
  "git",
  ["ls-files", "src", "public", "supabase/functions", "docs", "CLAUDE.md"],
  { encoding: "utf8" },
)
  .split("\n")
  .filter((file) => /\.(tsx?|json|md|txt|html)$/.test(file))
  // Exact copies of functions deployed elsewhere: they record what is live.
  .filter((file) => !file.startsWith("docs/edge-functions-outside-repo/"));

describe("brand name", () => {
  it("never shows the retired brand name", () => {
    expect(publicFiles.length).toBeGreaterThan(100);
    expect(
      publicFiles.filter((file) =>
        RETIRED_NAME.test(readFileSync(file, "utf8")),
      ),
    ).toEqual([]);
  });

  it("ends a page title with the brand once", () => {
    expect(withBrand("Contact")).toBe("Contact | YourHealth Checkup");
    expect(withBrand("Contact | YourHealth Checkup")).toBe(
      "Contact | YourHealth Checkup",
    );
  });
});
