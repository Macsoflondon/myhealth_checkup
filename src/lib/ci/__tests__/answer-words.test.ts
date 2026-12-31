import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { answerInWords } from "../../../../supabase/functions/_shared/answer-words";

// The functions and the database tell an admin what an answer meant in the
// same words. Each keeps its own copy, because neither can call the other.
// The newest migration that writes the function is the one production keeps.
const folder = resolve(import.meta.dirname, "../../../../supabase/migrations");
const WRITTEN =
  /create (?:or replace )?function private\.answer_in_words\b[\s\S]*?\$\$([\s\S]*?)\$\$/i;
const body =
  readdirSync(folder)
    .filter((file) => file.endsWith(".sql"))
    .sort()
    .map(
      (file) => WRITTEN.exec(readFileSync(resolve(folder, file), "utf8"))?.[1],
    )
    .filter(Boolean)
    .at(-1) ?? "";

/** The database's answer, read from the lines of its case expression. */
function inDatabase(status: number): string | undefined {
  for (const line of body.split("\n")) {
    const rule = /when p_status (in|=|>=) \(?([\d, ]+)\)? then '(.*)'/.exec(
      line,
    );
    if (rule) {
      const numbers = rule[2].split(",").map(Number);
      if (rule[1] === ">=" ? status >= numbers[0] : numbers.includes(status))
        return rule[3];
    }
    const other = /^\s*else '(.*)'/.exec(line);
    if (other) return other[1];
  }
  return undefined;
}

describe("an answer in words", () => {
  it("is the same in the functions and in the database", () => {
    expect(body.match(/\bthen\b/g)).toHaveLength(8);
    for (let status = 200; status < 600; status++)
      expect([status, answerInWords(status)]).toEqual([
        status,
        inDatabase(status),
      ]);
  });

  it("holds no status code", () => {
    for (let status = 200; status < 600; status++)
      expect(answerInWords(status)).not.toMatch(/\d/);
  });
});
