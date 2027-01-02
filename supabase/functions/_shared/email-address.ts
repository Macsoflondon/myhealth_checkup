// What the forms accept as an email address before anything is stored or
// sent. One rule for every function that emails an address a caller typed.

// A name, one @, and a domain with a dot. The characters that would let a
// second address or a display name in are no part of one address.
const ONE_ADDRESS =
  /^[^\s@<>(),;:"[\]\\]+@[^\s@<>(),;:"[\]\\]+\.[^\s@<>(),;:"[\]\\.]{2,}$/;
/** The longest address a mailbox can have. */
const LONGEST = 254;

/**
 * True for text that is one email address. An address that is too long is
 * refused, never cut: a cut address is someone else's. A control character
 * or half a character is no part of an address, and the database cannot
 * store a NUL.
 */
export function isEmailAddress(value: string): boolean {
  if (value.length > LONGEST) return false;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
    // Half a character: one of a pair of code units without the other. (The
    // site's type check also reads this file, and its library has no
    // isWellFormed.)
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return ONE_ADDRESS.test(value);
}
