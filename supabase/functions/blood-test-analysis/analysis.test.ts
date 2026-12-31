import { strict as assert } from "node:assert";
import { isNamed } from "./analysis.ts";

/**
 * The library lookup sends the visitor's own words as a pattern in a quoted
 * value. These tests read the filter the way the API and the database do, and
 * fail when a sign in a name can end the value, or mean something in the
 * pattern.
 */

const OPEN = 'biomarker_name.imatch."';

/** What the API reads from a quoted value: a backslash gives the next sign. */
function unquoted(filter: string): string | null {
  if (!filter.startsWith(OPEN) || !filter.endsWith('"')) return null;
  const body = filter.slice(OPEN.length, -1);
  let out = "";
  for (let i = 0; i < body.length; i++) {
    // A bare quote would end the value here, and the rest would be read as filters.
    if (body[i] === '"') return null;
    if (body[i] === "\\") {
      i += 1;
      if (i >= body.length) return null;
    }
    out += body[i];
  }
  return out;
}

/** The one text a pattern matches, or null when a sign in it is not plain. */
function onlyMatch(pattern: string): string | null {
  if (!pattern.startsWith("^") || !pattern.endsWith("$")) return null;
  const body = pattern.slice(1, -1);
  let out = "";
  for (let i = 0; i < body.length; i++) {
    const sign = /[!-/:-@[-`{-~]/.test(body[i]);
    if (body[i] === "\\") {
      i += 1;
      // A backslash before a letter or digit is a class, such as \d.
      if (i >= body.length || /[A-Za-z0-9]/.test(body[i])) return null;
    } else if (sign) return null;
    out += body[i];
  }
  return out;
}

const read = (name: string) => {
  const pattern = unquoted(isNamed(name));
  return pattern === null ? null : onlyMatch(pattern);
};

Deno.test("a library name with signs is asked for as itself", () => {
  for (const [name, filter] of [
    ["Ferritin", 'biomarker_name.imatch."^Ferritin$"'],
    ["HLA-B*15:02", 'biomarker_name.imatch."^HLA\\\\-B\\\\*15\\\\:02$"'],
    [
      "AFP-L3% (Lens Culinaris Agglutinin-Reactive AFP)",
      'biomarker_name.imatch."^AFP\\\\-L3\\\\% \\\\(Lens Culinaris Agglutinin\\\\-Reactive AFP\\\\)$"',
    ],
    ['say "x"', 'biomarker_name.imatch."^say \\\\\\"x\\\\\\"$"'],
    ["a\\b", 'biomarker_name.imatch."^a\\\\\\\\b$"'],
  ] as const)
    assert.equal(isNamed(name), filter);
});

Deno.test(
  "no name can end the value or leave a sign that means something",
  () => {
    // Every text of up to three of these: letters, a space, a letter that is
    // not ASCII, and the signs the API, LIKE and a pattern give a meaning to.
    const alphabet = [
      "a",
      "B",
      "7",
      " ",
      "µ",
      "\\",
      '"',
      "*",
      "%",
      "_",
      ".",
      "^",
      "$",
      "(",
      ")",
      ",",
      "|",
      "[",
      "]",
      "{",
      "}",
      "+",
      "?",
      ":",
      "=",
      "'",
      "-",
    ];
    let checked = 0;
    const check = (name: string) => {
      checked += 1;
      assert.equal(read(name), name, JSON.stringify(name));
    };
    for (const a of alphabet) {
      check(a);
      for (const b of alphabet) {
        check(a + b);
        for (const c of alphabet) check(a + b + c);
      }
    }
    assert.equal(checked, 27 + 27 ** 2 + 27 ** 3);
  },
);

Deno.test(
  "a reading named with a star asks for that name, not for everything",
  () => {
    for (const name of [
      "*",
      "%",
      "_",
      ".*",
      "***=",
      "(?i)x",
      "x|y",
      '") or (id.gt."0',
    ])
      assert.equal(read(name), name, name);
    // The filter of the API's own "anything" sign is gone.
    assert.ok(!isNamed("*").includes("ilike"));
  },
);
