import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import AccreditedProvidersBar from "@/components/sections/AccreditedProvidersBar";
import {
  accreditationCountLines,
  toShownAccreditations,
  type AccreditationRow,
} from "@/lib/provider-accreditation";
import { TestProviders } from "@/test/test-providers";

/**
 * The home page said "UKAS-accredited labs", "CQC-regulated clinics" and "ISO
 * 15189 certification" about the providers as a group, and "Every provider
 * we list uses a UKAS-accredited laboratory or a CQC-regulated clinic". The
 * record shows neither for three of the nine. The row now counts what the
 * record shows.
 */
const row = (
  provider_id: string,
  scheme: string,
  over: Partial<AccreditationRow> = {},
): AccreditationRow => ({
  provider_id,
  scheme,
  status: "verified",
  holder_name: null,
  holder_is_partner: null,
  reference: "ref",
  register_url: null,
  evidence_url: null,
  scope_note: null,
  covers_testing: scheme === "cqc" ? true : null,
  checked_on: "2026-12-30",
  is_shown: true,
  ...over,
});

const labels = () =>
  screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);

describe("the standards row on the home page", () => {
  it("counts the providers the record shows, scheme by scheme", () => {
    render(
      <TestProviders
        accreditations={toShownAccreditations([
          row("randox", "ukas"),
          row("randox", "iso15189"),
          row("randox", "cqc"),
          row("clinilabs", "ukas"),
          row("goodbody-clinic", "cqc"),
          row("medical-diagnosis", "cqc"),
          // Not shown: a claim, and a registration that does not cover testing.
          row("lola-health", "ukas", { status: "claimed" }),
          row("lola-health", "cqc", { covers_testing: false }),
        ])}
      >
        <AccreditedProvidersBar />
      </TestProviders>,
    );
    expect(labels().slice(0, 2)).toEqual([
      "2 providers use a UKAS-accredited laboratory",
      "3 providers are registered with the CQC",
    ]);
  });

  it("says nothing about accreditation when the record shows nothing or has not loaded", () => {
    render(<AccreditedProvidersBar />, { wrapper: TestProviders });
    expect(labels().join(" ")).not.toMatch(/UKAS|CQC|ISO 15189|accredit/i);
    expect(labels()).toHaveLength(3);
  });

  it("types no accreditation label and no count", () => {
    const source = readFileSync(
      "src/components/sections/AccreditedProvidersBar.tsx",
      "utf8",
    );
    const labelsTyped = [...source.matchAll(/label: "([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(labelsTyped.join(" ")).not.toMatch(/UKAS|CQC|ISO|accredit|\d/i);
  });

  it("the browser test accepts the counted lines and nothing the row used to claim", () => {
    // tests/e2e/accredited-providers-bar.spec.ts runs against the real page.
    // Its pattern must follow the wording written in provider-accreditation.ts.
    const spec = readFileSync(
      "tests/e2e/accredited-providers-bar.spec.ts",
      "utf8",
    );
    const pattern = spec.match(/const COUNTED =\s*\/(.+)\/;/)?.[1];
    expect(pattern).toBeTruthy();
    const counted = new RegExp(pattern!);
    for (const counts of [
      { ukas: 1, cqc: 1 },
      { ukas: 4, cqc: 5 },
      { ukas: 12, cqc: 10 },
    ]) {
      const lines = accreditationCountLines(counts);
      expect(lines).toHaveLength(2);
      for (const line of lines) expect(line).toMatch(counted);
    }
    for (const claim of [
      "UKAS-accredited labs",
      "CQC-regulated clinics",
      "ISO 15189 certification",
      "0 providers use a UKAS-accredited laboratory",
    ])
      expect(claim).not.toMatch(counted);
  });
});

describe("the home page sentence about accreditation", () => {
  const home = readFileSync("src/pages/Index.tsx", "utf8").replace(/\s+/g, " ");

  it("no longer says every provider holds one", () => {
    expect(home).not.toMatch(/Every provider we list/i);
    expect(home).not.toMatch(/accredited options/i);
  });

  it("says what a badge means, which the record's own rule makes true", () => {
    // A row is shown only with a register reference (is_shown in the
    // database, toShownAccreditations in the browser).
    expect(home).toContain(
      "A UKAS or CQC badge beside a test means we hold the register reference for the laboratory or the provider.",
    );
    expect(
      toShownAccreditations([row("randox", "ukas", { reference: null })]),
    ).toEqual([]);
  });
});
