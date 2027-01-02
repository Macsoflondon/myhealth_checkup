import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * An email leaves through sendEmail (supabase/functions/_shared/email.ts):
 * a time limit on the request, one retry for a busy service, Resend's test
 * address only after "domain is not verified", and the real outcome. A
 * caller that talks to the email service itself has none of that, and a
 * refused email then reads as sent.
 *
 * No file but the sender itself may call the service.
 */
const SENDER = "supabase/functions/_shared/email.ts";

const callsEmailService = (source: string): boolean =>
  /api\.resend\.com|(?:from|import)\s*\(?\s*["'][^"']*\b(?:resend|nodemailer|denomailer|smtp|sendgrid|mailgun|postmark)\b[^"']*["']/i.test(
    source,
  );

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name === "_vendor") return [];
    const path = join(directory, entry.name).replaceAll("\\", "/");
    if (entry.isDirectory()) return files(path);
    return /\.[cm]?[jt]sx?$/.test(path) &&
      !/\.(test|spec)\.[cm]?[jt]sx?$|_test\.ts$/.test(path)
      ? [path]
      : [];
  });
}

it("guard recognises a call to the email service", () => {
  expect(callsEmailService('fetch("https://api.resend.com/emails")')).toBe(
    true,
  );
  expect(
    callsEmailService('import { Resend } from "https://esm.sh/resend@2.0.0";'),
  ).toBe(true);
  expect(callsEmailService('import { Resend } from "npm:resend";')).toBe(true);
  expect(
    callsEmailService('import { sendEmail } from "../_shared/email.ts";'),
  ).toBe(false);
  expect(callsEmailService('import { Resend } from "resend";')).toBe(true);
  expect(callsEmailService("// Resend refused the email")).toBe(false);
});

it("no function or server file calls the email service but the sender", () => {
  const callers = [...files("src"), ...files("supabase/functions")].filter(
    (path) => callsEmailService(readFileSync(path, "utf8")),
  );
  expect(callers).toEqual([SENDER]);
});

it("no migration makes the database call the email service", () => {
  const callers = readdirSync("supabase/migrations").filter((file) =>
    /api\.resend\.com/.test(
      readFileSync(join("supabase/migrations", file), "utf8"),
    ),
  );
  expect(callers).toEqual([]);
});

it("every email carries the platform's name from the one shared constant", () => {
  const typed = [...files("src"), ...files("supabase/functions")].flatMap(
    (path) =>
      [...readFileSync(path, "utf8").matchAll(/fromName: ([^,}\n]+)/g)]
        .map((match) => match[1]!.trim())
        .filter((name) => !/^(string;|(BRAND|ALERT)_SENDER_NAME)$/.test(name))
        .map((name) => `${path}: ${name}`),
  );
  expect(typed).toEqual([]);
});
