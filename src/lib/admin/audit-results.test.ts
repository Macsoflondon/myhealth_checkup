import { describe, expect, it } from "vitest";
import {
  describeImageRun,
  describeIndexNow,
  describeLeakedPasswords,
  describeSecurityScan,
  describeSitemap,
} from "./audit-results";

describe("Audit centre results", () => {
  it("counts the pictures that are not fine", () => {
    expect(
      describeImageRun({
        ok: true,
        run_id: "r",
        checked: 739,
        counts: {
          ok: 609,
          missing: 122,
          placeholder: 0,
          unreachable: 0,
          wrong_type: 0,
          wrong_host: 8,
        },
      }),
    ).toEqual({
      tone: "warn",
      message:
        "739 pictures checked: 609 fine, 122 with no picture stored, 8 on another site's address.",
    });
  });

  it("reports what Google answered, and when its status is missing", () => {
    expect(
      describeSitemap({
        ok: true,
        submitted_at: "2026-12-29T13:05:00Z",
        google: {
          last_downloaded: "2026-12-29T05:00:00Z",
          urls: 1012,
          errors: 0,
          warnings: 2,
        },
      }),
    ).toEqual({
      tone: "ok",
      message:
        "Google took the sitemap at 13:05. Google last read it on 29 Dec, 05:00: 1,012 addresses, 0 errors, 2 warnings.",
    });
    expect(
      describeSitemap({
        ok: true,
        submitted_at: "2026-12-29T13:05:00Z",
        google: null,
      }).tone,
    ).toBe("warn");
  });

  it("says how many addresses IndexNow took when it refused some", () => {
    expect(
      describeIndexNow({ submitted: 1012, total: 1012, batches: [] }).tone,
    ).toBe("ok");
    expect(
      describeIndexNow({
        submitted: 0,
        total: 1012,
        batches: [{ submitted: 1012, status: 429 }],
      }),
    ).toEqual({
      tone: "error",
      message:
        "IndexNow took 0 of 1,012 addresses. It asked us to slow down (HTTP 429). Try again tomorrow.",
    });
  });

  it("separates protection that is on, off and not known", () => {
    expect(describeLeakedPasswords({ status: "enabled" }).tone).toBe("ok");
    expect(describeLeakedPasswords({ status: "disabled" }).tone).toBe("error");
    expect(
      describeLeakedPasswords({ status: "unknown", detail: "No answer." })
        .message,
    ).toBe("Not known. No answer.");
  });

  it("says when a scan found a change", () => {
    const scan = (has_diff: boolean) =>
      describeSecurityScan({
        total_findings: 6,
        error_count: 0,
        warn_count: 6,
        diff: { has_diff, added_count: 1, removed_count: 0, modified_count: 0 },
      });
    expect(scan(false).tone).toBe("ok");
    expect(scan(true).message).toMatch(/1 new, 0 gone, 0 different/);
  });

  it.each([
    describeImageRun,
    describeSecurityScan,
    describeLeakedPasswords,
    describeIndexNow,
    describeSitemap,
  ])("never calls an answer it cannot read a success", (describeAnswer) => {
    for (const answer of [null, undefined, "ok", {}, { ok: false }, []])
      expect(describeAnswer(answer).tone).not.toBe("ok");
  });
});
