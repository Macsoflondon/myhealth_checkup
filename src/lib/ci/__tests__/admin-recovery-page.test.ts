import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The recovery page states figures that the admin-recovery function decides.
// A change to one of them there must change the page too.
const fn = readFileSync("supabase/functions/admin-recovery/index.ts", "utf8");
const page = readFileSync("src/pages/AdminRecovery.tsx", "utf8").replace(
  /\s+/g,
  " ",
);

function figure(name: string): number {
  const found = new RegExp(`const ${name} = (\\d+);`).exec(fn);
  if (!found) throw new Error(`${name} is not in admin-recovery/index.ts`);
  return Number(found[1]);
}

describe("the recovery page says what the function does", () => {
  it("names the function's token life, password length and attempt limit", () => {
    expect(page).toContain(
      `expire after ${figure("TOKEN_TTL_MINUTES")} minutes`,
    );
    expect(page).toContain(
      `at least ${figure("MIN_PASSWORD_LENGTH")} characters`,
    );
    expect(page).toContain(
      `One network may make ${figure("ATTEMPTS_PER_HOUR")} attempts an hour, and each is logged.`,
    );
  });
});
