import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";

/**
 * The site ships no accreditation or certification logo. A badge is worded
 * from the accreditation record (`AccreditationBadges.tsx`), and the UKAS and
 * CQC marks need their owners' permission. Unused logo files lay in `public`
 * and `src/assets/compliance` until 31/12/2026, one of them under the name
 * "companies-house-logo.svg".
 */
const MARK =
  /(?:^|[\/_-])(?:ukas|cqc|iso(?:-?15189)?|accreditation|accredited|compliance|cyber-essentials|ico)[a-z0-9-]*[-_](?:logos?|badges?|mark)\b|assets\/compliance\//i;

const images = execFileSync("git", ["ls-files", "public", "src"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
})
  .split("\n")
  .filter((file) =>
    /\.(?:svg|png|jpe?g|webp|avif|gif)(?:\.asset\.json)?$/i.test(file),
  );

describe("accreditation logos", () => {
  it("are not among the site's pictures", () => {
    expect(images.length).toBeGreaterThan(50);
    expect(images.filter((file) => MARK.test(file))).toEqual([]);
  });

  it.each([
    "public/ukas-logo.png",
    "public/accreditation-logos.png",
    "public/iso-logo.png",
    "src/assets/compliance/companies-house-logo.svg",
    "src/assets/compliance-badges.svg",
  ])("would catch %s", (file) => expect(MARK.test(file)).toBe(true));
});
