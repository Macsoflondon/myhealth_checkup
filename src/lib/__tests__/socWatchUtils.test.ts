import { describe, expect, it } from "vitest";
import {
  compareSeverityThenTime,
  maskSensitiveIdentifier,
  networkLabel,
  normaliseSocSeverity,
  severityFromHttpStatus,
} from "../socWatchUtils";

describe("socWatchUtils", () => {
  it("normalises operational severity labels", () => {
    expect(normaliseSocSeverity("critical")).toBe("critical");
    expect(normaliseSocSeverity("ERROR")).toBe("high");
    expect(normaliseSocSeverity("warning")).toBe("medium");
    expect(normaliseSocSeverity("unknown")).toBe("info");
  });

  it("classifies HTTP status codes without leaking transport detail", () => {
    expect(severityFromHttpStatus(503)).toBe("high");
    expect(severityFromHttpStatus(403)).toBe("medium");
    expect(severityFromHttpStatus(302)).toBe("low");
    expect(severityFromHttpStatus(200)).toBe("info");
  });

  it("masks user, email and IP identifiers for GDPR-safe displays", () => {
    expect(maskSensitiveIdentifier("192.168.10.22")).toBe("192.168.10.•••");
    expect(maskSensitiveIdentifier("person@example.co.uk")).toBe(
      "p•••@example.co.uk",
    );
    expect(
      maskSensitiveIdentifier("7f0d79ec-0db6-4a31-b2fd-bbb9dbd902da"),
    ).toBe("7f0d79…02da");
  });

  it("shows a keyed network hash as a short reference and anything else as it is", () => {
    const hash = "3fa9c2d4e1b0".padEnd(64, "a");
    expect(networkLabel(hash)).toBe("Network 3fa9c2d4e1b0");
    expect(networkLabel("203.0.113.9")).toBe("203.0.113.9");
    expect(networkLabel(hash.toUpperCase())).toBe(hash.toUpperCase());
    expect(networkLabel(null)).toBe("–");
    expect(networkLabel("")).toBe("–");
  });

  it("orders higher severity before newer lower-severity records", () => {
    const ordered = [
      { severity: "low" as const, occurredAt: "2026-07-05T11:00:00Z" },
      { severity: "critical" as const, occurredAt: "2026-07-05T10:00:00Z" },
    ].sort(compareSeverityThenTime);

    expect(ordered[0].severity).toBe("critical");
  });
});
