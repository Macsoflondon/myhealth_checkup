import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * scripts/audit-card-external-links.mjs, run on a copy of the files it reads
 * with one fault each. Until 31/12/2026 it did not see ProviderBookingLink,
 * and passed over a listed file that was gone.
 */
const SCRIPT = join(process.cwd(), "scripts/audit-card-external-links.mjs");
const surfaces = [
  ...readFileSync(SCRIPT, "utf8").matchAll(/^ {2}"(src\/[^"]+\.tsx)",$/gm),
].map((match) => match[1]!);
const TABLE = "src/components/compare/TestProviderPriceTable.tsx";
const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function audit(change?: { file: string; text: string | null }) {
  const dir = mkdtempSync(join(tmpdir(), "card-links-"));
  made.push(dir);
  for (const file of [...surfaces, TABLE]) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    cpSync(file, join(dir, file));
  }
  if (change?.text === null) rmSync(join(dir, change.file));
  else if (change) writeFileSync(join(dir, change.file), change.text);
  const run = spawnSync("node", [SCRIPT], { cwd: dir, encoding: "utf8" });
  return { code: run.status, output: run.stdout + run.stderr };
}

const link = (inside: string) => `
  <Button asChild>
    <ProviderBookingLink
      url={provider.url}
      placement="comparison"
      ${inside}
    </ProviderBookingLink>
  </Button>`;

describe("card link audit", () => {
  it("passes the site as it is", () => {
    expect(surfaces.length).toBeGreaterThan(10);
    const { code, output } = audit();
    expect(output).toContain("0 fault(s)");
    expect(code).toBe(0);
  });

  it.each([
    [">\n      Book now\n      <Icon />", 0],
    ['aria-label="Book this test with Medichecks"\n    >\n      Go', 0],
    [">\n      View details", 1],
    // What is inside braces is not a word on the page.
    [">\n      {bookingLabel}", 1],
    ['aria-label="View details"\n    >\n      Book', 1],
  ])("reads what a booking link says: %s", (inside, code) => {
    const result = audit({ file: TABLE, text: link(inside) });
    expect(result.code, result.output).toBe(code);
  });

  // The shared words of src/lib/booking-words.ts, whole or not at all.
  it.each([
    ["{words.text}", "{words.name}", 0],
    ["{words.text}", '"View details"', 1],
    ["View details", "{words.name}", 1],
  ])(
    "takes the shared words for the text and the name: %s, %s",
    (text, name, code) => {
      const imports = `import { bookingWords } from "@/lib/booking-words";\nconst words = bookingWords(test, {});\n`;
      const inside = `aria-label=${name}\n    >\n      ${text}`;
      const shared = audit({ file: TABLE, text: imports + link(inside) });
      expect(shared.code, shared.output).toBe(code);
      // The same names mean nothing in a file that does not use that function.
      if (code === 0)
        expect(audit({ file: TABLE, text: link(inside) }).code).toBe(1);
    },
  );

  it("fails when a listed file is gone", () => {
    const { code, output } = audit({ file: surfaces[0]!, text: null });
    expect(output).toContain(`${surfaces[0]} is not there`);
    expect(code).toBe(1);
  });

  it("fails when it finds no booking link at all", () => {
    const { code, output } = audit({ file: TABLE, text: "" });
    expect(output).toContain("nothing was checked");
    expect(code).toBe(1);
  });
});
