import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * White on the brand turquoise is 2.20:1 (contrast.test.ts), which many
 * people cannot read. styles.css turns the text of a turquoise link or button
 * navy inside `main`, but only for a plain class. It does not reach another
 * element, an inline style, a hover colour or the turquoise end of a gradient.
 * A browser found all four on public pages on 31/12/2026.
 */
const ROOT = process.cwd();
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return /^(?:__tests__|control|admin)$/.test(entry.name)
        ? []
        : files(path);
    return /\.tsx$/.test(entry.name) && !/\.(?:test|spec)\./.test(entry.name)
      ? [path]
      : [];
  });

const TURQUOISE = String.raw`(?:brand-turquoise|\[#22c0d4\])`;
const SOLID = new RegExp(String.raw`(?:^|\s)bg-${TURQUOISE}(?=\s|$)`, "i");
const HOVER = new RegExp(
  String.raw`(?:^|\s)hover:bg-${TURQUOISE}(?=\s|$)`,
  "i",
);
const GRADIENT = new RegExp(
  String.raw`(?:^|\s)(?:from|via|to)-${TURQUOISE}(?=\s|$)`,
  "i",
);
const has = (classes: string, name: string) =>
  classes.split(/\s+/).includes(name);

/** Whether the element that holds a place is one styles.css turns navy. */
const recoloured = (source: string, at: number) => {
  const tag = [...source.slice(0, at).matchAll(/<([A-Za-z][\w.]*)/g)].at(-1);
  return /^(?:a|button|Button|Link)$/.test(tag?.[1] ?? "");
};

/** The faults in one file's source. */
function whiteOnTurquoise(source: string): string[] {
  const found: string[] = [];
  // Every text that holds class names, those handed to cn() or kept in a
  // constant included.
  for (const match of [
    ...source.matchAll(/className="([^"]*)"/g),
    ...source.matchAll(/(?<!className=)"([^"\n]*)"/g),
    ...source.matchAll(/`([^`]*)`/g),
  ]) {
    const classes = match[1]!;
    const white = has(classes, "text-white");
    if (
      (white && SOLID.test(classes) && !recoloured(source, match.index)) ||
      (white && GRADIENT.test(classes)) ||
      (HOVER.test(classes) && has(classes, "hover:text-white"))
    )
      found.push(classes);
  }
  for (const match of source.matchAll(
    /background: (?:COLORS\.accent|UTC_TURQUOISE|"#22c0d4"),\s*color: "(?:#fff|#ffffff|white)"/gi,
  ))
    found.push(match[0]);
  return found;
}

describe("white text on turquoise", () => {
  it("is on no public page where the site's colour rule does not reach it", () => {
    const found = files(join(ROOT, "src")).flatMap((path) =>
      whiteOnTurquoise(readFileSync(path, "utf8")).map(
        (what) => `${relative(ROOT, path)}: ${what.slice(0, 90)}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it.each([
    [`<div className="bg-brand-turquoise text-white" />`, 1],
    [`<Button className="from-[#22c0d4] to-[#e70d69] text-white" />`, 1],
    [`<button className="hover:bg-[#22c0d4] hover:text-white" />`, 1],
    [`<div className={cn("p-2 bg-brand-turquoise text-white", x)} />`, 1],
    ['<div className={`p-2 ${on ? "bg-[#22c0d4] text-white" : ""}`} />', 1],
    [`<b style={{ background: COLORS.accent, color: "#fff" }} />`, 1],
    [`<button className="bg-brand-turquoise text-white" />`, 0],
    [`<div className="bg-[#22c0d4]/10 text-white" />`, 0],
    [`<div className="bg-brand-turquoise text-brand-navy" />`, 0],
  ])("%s", (source, faults) => {
    expect(whiteOnTurquoise(source)).toHaveLength(faults);
  });
});
