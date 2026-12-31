import { assertEquals } from "jsr:@std/assert@1.0.19";
import { isEmailAddress } from "./email-address.ts";

Deno.test("one address passes, whatever letters it uses", () => {
  for (const address of [
    "a@example.test",
    "first.last+tag@sub.example.co.uk",
    "o'neil@example.test",
    "zoë@exämple.test",
    // A whole character made of two code units.
    "a😀@example.test",
    `${"a".repeat(240)}@example.test`,
  ])
    assertEquals(isEmailAddress(address), true, address);
});

Deno.test("anything that is not one address is refused", () => {
  for (const address of [
    "",
    "nobody",
    "a@example",
    "a@example.",
    "a@example.t",
    "@example.test",
    "a@@example.test",
    "a@b@example.test",
    "a b@example.test",
    " a@example.test",
    // A second address, or a name around one.
    "a@example.test,b@example.test",
    "a@example.test;b@example.test",
    "someone <a@example.test>",
    "a@example.test>,<b",
    '"a b"@example.test',
    "a@[203.0.113.9]",
    "a\\b@example.test",
    // A header would start on the next line.
    "a@example.test\r\nBcc: b@example.test",
    "a@example.test\u0000",
    "a\u0007@example.test",
    "a\u007f@example.test",
    // Half a character: the first half alone, the second alone, the first last.
    "a\ud83d@example.test",
    "a\ude00@example.test",
    "a@example.test\ud83d",
    // Too long for a mailbox: refused, not cut to someone else's address.
    `${"a".repeat(245)}@example.community`,
  ])
    assertEquals(isEmailAddress(address), false, JSON.stringify(address));
});
