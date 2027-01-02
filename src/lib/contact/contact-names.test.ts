import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  contactFormSchema,
  contactInputSchema,
  type ContactFormData,
} from "./contact.shared";
import { readContactInput } from "./contact.functions";

const message = (over: Partial<ContactFormData>) => ({
  firstName: "Alex",
  lastName: "Example",
  email: "alex@example.test",
  phone: "",
  subject: "A question",
  message: "Is this test sold as a home kit?",
  ...over,
});

const accepted = [
  "José",
  "Jose\u0301",
  "Zoë",
  "Müller",
  "O’Brien",
  "O'Brien",
  "Smith-Jones",
  "St. John",
  "محمد",
  "山田 太郎",
  "たろう",
  "Владимир",
];
const refused = [
  "Alex7",
  "<b>Alex</b>",
  "Alex\u0000",
  "Alex\nBcc",
  "Alex\tB",
  "'-.",
  "alex@x",
  "",
  "   ",
  "é".repeat(101),
];

describe("a name on the contact form", () => {
  it.each(accepted)("accepts %s on the page and on the server", (name) => {
    for (const field of ["firstName", "lastName"] as const) {
      expect(
        contactFormSchema.safeParse(message({ [field]: name })).success,
      ).toBe(true);
      expect(readContactInput(message({ [field]: name }))[field]).toBe(name);
    }
  });

  it.each(refused)("refuses %j on the page and on the server", (name) => {
    for (const field of ["firstName", "lastName"] as const) {
      expect(
        contactFormSchema.safeParse(message({ [field]: name })).success,
      ).toBe(false);
      expect(() => readContactInput(message({ [field]: name }))).toThrow(
        /could not accept this form/,
      );
    }
  });

  it("is one rule: the page has no schema of its own", () => {
    const page = readFileSync("src/pages/ContactPage.tsx", "utf8");
    expect(page).toContain("zodResolver(contactFormSchema)");
    expect(page).not.toMatch(/z\.object|a-zA-Z/);
    // The server refuses a phone number the page would refuse.
    expect(
      contactInputSchema.safeParse(message({ phone: "<script>" })).success,
    ).toBe(false);
  });
});
