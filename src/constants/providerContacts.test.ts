import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getProviderContact } from "./providerContacts";

/**
 * One copy of a provider's contact details.
 *
 * Until 31/12/2026 the provider page and the test page each read their own
 * typed copy. Goodbody Clinic's test page printed "020 7099 6657" and its
 * provider page "01225 444 144". London Medical Laboratory and Lola Health
 * differed in the same way.
 */
// A UK phone number or an email address that is a whole quoted value, a link's
// address or the whole text of a tag.
const PHONE = /(?:["'`>]|\btel:)(?:\+44 ?\d|0\d)[\d ]{8,13}["'`<]/;
const EMAIL = /(?:["'`>]|\bmailto:)[\w.+-]+@[\w-]+(?:\.[\w-]+)+["'`<?]/;

const typedFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === "__tests__" ? [] : typedFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [path]
      : [];
  });

describe("a provider's contact details", () => {
  it("are typed in one file only", () => {
    // Every file, not a list of the ones that held a copy before.
    // Admin forms show made-up addresses as examples, and list no provider.
    const files = typedFiles("src").filter(
      (file) => !/\/(?:admin|control)\/|\/Admin/.test(file),
    );
    expect(files.length).toBeGreaterThan(500);
    const elsewhere = files
      .filter((file) => !file.endsWith("providerContacts.ts"))
      .filter((file) => {
        // Our own addresses are no provider's.
        const text = readFileSync(file, "utf8").replace(
          /\b[\w.+-]{1,40}@myhealthcheckup\.co\.uk/g,
          "",
        );
        return PHONE.test(text) || EMAIL.test(text);
      });
    expect(elsewhere).toEqual([]);
  });

  it("would be caught if one were typed into another file", () => {
    for (const line of [
      'supportPhone: "020 7099 6657",',
      "phone: '+44 204 525 8805',",
      'email: "info@goodbodyclinic.com",',
      '<a href="tel:02070996657">Call</a>',
      "<span>020 7099 6657</span>",
      '<a href="mailto:info@goodbodyclinic.com?subject=x">Write</a>',
    ])
      expect(PHONE.test(line) || EMAIL.test(line), line).toBe(true);
    for (const line of [
      'logo: "/assets/provider-logo@2x-1234567890.webp",',
      'color: "#081129",',
      'id: "0800",',
    ])
      expect(PHONE.test(line) || EMAIL.test(line), line).toBe(false);
  });

  it("keep the two numbers both typed copies agreed on", () => {
    expect(getProviderContact("medichecks")).toEqual({
      phone: "03450 600 600",
    });
    expect(getProviderContact("randox-health")).toEqual({
      phone: "0800 254 5130",
    });
  });

  it("show nothing where the two copies disagreed or only one held a value", () => {
    for (const provider of [
      "goodbody-clinic",
      "london-medical-laboratory",
      "lola-health",
      "clinilabs",
      "medical-diagnosis",
      "london-health-company",
      "sports-blood-tests",
      "no-such-provider",
    ])
      expect(getProviderContact(provider), provider).toEqual({});
  });
});
