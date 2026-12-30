import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Every button and link on a screen does something.
 *
 * A button has an action of its own, or submits the form it sits in, or is
 * handed its action by the trigger that wraps it, or is switched off. A link
 * has an address. No control sits inside another control: a button inside a
 * link, or a button inside a button, is invalid HTML, and a keyboard or
 * screen reader user meets two controls where the screen shows one.
 */
const ROOT = process.cwd();
const SCREENS = ["src/components", "src/pages", "src/routes"];

/** Wrappers that give their child its action when the child is passed `asChild`. */
const HANDS_OVER_ACTION =
  /Trigger$|^(ConfirmButton|DropdownMenuItem|AlertDialogAction|AlertDialogCancel|DialogClose|SheetClose|PopoverClose)$/;
/** Wrappers that always give their child its action. */
const ALWAYS_HANDS_OVER =
  /^(ConfirmButton|DropdownMenuItem|AlertDialogAction|AlertDialogCancel)$/;

type Opening = ts.JsxOpeningElement | ts.JsxSelfClosingElement;

const attribute = (el: Opening, name: string) =>
  el.attributes.properties.find(
    (a): a is ts.JsxAttribute =>
      ts.isJsxAttribute(a) && a.name.getText() === name,
  );
const spreads = (el: Opening) =>
  el.attributes.properties.some((a) => ts.isJsxSpreadAttribute(a));

interface Around {
  inForm: boolean;
  parentTag?: string;
  parentHandsOver?: boolean;
  inside?: string;
  insideLine?: number;
}

export function deadControls(file: string, source: string): string[] {
  const src = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const lineOf = (node: ts.Node) =>
    src.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  const found: string[] = [];

  const visit = (node: ts.Node, around: Around) => {
    let next = around;
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const el = ts.isJsxElement(node) ? node.openingElement : node;
      const tag = el.tagName.getText();
      const where = `${file}:${lineOf(el)}`;
      const asChild = Boolean(attribute(el, "asChild"));
      if (tag === "form") next = { ...next, inForm: true };

      const isControl =
        ["a", "Link", "NavLink", "button", "Button"].includes(tag) && !asChild;
      if (isControl && around.inside) {
        found.push(
          `${where} <${tag}> sits inside the <${around.inside}> on line ${around.insideLine}`,
        );
      }
      if (isControl) next = { ...next, inside: tag, insideLine: lineOf(el) };

      if (tag === "Button" || tag === "button") {
        const onClick = attribute(el, "onClick");
        const type = attribute(el, "type");
        const submits = Boolean(type && /submit/.test(type.getText()));
        const disabled = attribute(el, "disabled");
        const off = Boolean(
          disabled &&
          (!disabled.initializer ||
            /^\{true\}$/.test(disabled.initializer.getText())),
        );
        const handedAction =
          around.parentHandsOver === true &&
          around.parentTag !== undefined &&
          HANDS_OVER_ACTION.test(around.parentTag);
        const submitsAForm =
          (submits && (around.inForm || Boolean(attribute(el, "form")))) ||
          // A bare <button> inside a form submits it.
          (around.inForm && !type && tag === "button");
        if (
          !onClick &&
          !asChild &&
          !off &&
          !spreads(el) &&
          !handedAction &&
          !submitsAForm
        ) {
          found.push(`${where} <${tag}> has no action`);
        }
        if (
          onClick?.initializer &&
          /^\{\s*\(\)\s*=>\s*\{\s*\}\s*\}$/.test(onClick.initializer.getText())
        ) {
          found.push(`${where} <${tag}> has an empty action`);
        }
      }

      if (tag === "a" && !spreads(el)) {
        const href = attribute(el, "href");
        const value = href?.initializer?.getText() ?? "";
        if (!href) found.push(`${where} <a> has no address`);
        else if (/^"#?"$|^\{"#?"\}$/.test(value)) {
          found.push(`${where} <a> goes nowhere (${value})`);
        }
      }

      next = {
        ...next,
        parentTag: tag,
        parentHandsOver: asChild || ALWAYS_HANDS_OVER.test(tag),
      };
    }
    ts.forEachChild(node, (child) => visit(child, next));
  };

  visit(src, { inForm: false });
  return found;
}

function screenFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return screenFiles(path);
    return /\.tsx$/.test(entry.name) && !/\.(test|spec)\.tsx$/.test(entry.name)
      ? [path]
      : [];
  });
}

describe("every button and link does something", () => {
  it("finds each kind of dead control in a planted screen", () => {
    const planted = `
      export function Planted() {
        return (
          <div>
            <Button>No action</Button>
            <Button onClick={() => {}}>Empty action</Button>
            <a>No address</a>
            <a href="#">Nowhere</a>
            <Button type="submit">Submit with no form</Button>
            <Link to="/a"><Button onClick={go}>Button in a link</Button></Link>
            <button onClick={go}><Button onClick={go}>Button in a button</Button></button>
          </div>
        );
      }`;
    expect(
      deadControls("Planted.tsx", planted).map((line) =>
        line.replace(/^Planted\.tsx:\d+ /, ""),
      ),
    ).toEqual([
      "<Button> has no action",
      "<Button> has an empty action",
      "<a> has no address",
      '<a> goes nowhere ("#")',
      "<Button> has no action",
      "<Button> sits inside the <Link> on line 10",
      "<Button> sits inside the <button> on line 11",
    ]);
  });

  it("accepts each way a control gets its action", () => {
    const sound = `
      export function Sound() {
        return (
          <div>
            <Button onClick={save}>Save</Button>
            <form onSubmit={save}><Button type="submit">Send</Button></form>
            <form onSubmit={save}><button>Send</button></form>
            <Button type="submit" form="details">Send</Button>
            <DialogTrigger asChild><Button>Open</Button></DialogTrigger>
            <ConfirmButton><Button>Delete</Button></ConfirmButton>
            <Button asChild><Link to="/compare">Compare</Link></Button>
            <Button disabled>Unavailable</Button>
            <Button {...props}>Passed in</Button>
            <a href="/tests">Tests</a>
          </div>
        );
      }`;
    expect(deadControls("Sound.tsx", sound)).toEqual([]);
  });

  it("holds on every screen in the site and in Crux Control", () => {
    const files = SCREENS.flatMap((dir) => screenFiles(join(ROOT, dir)));
    expect(files.length).toBeGreaterThan(300);
    const found = files.flatMap((path) =>
      deadControls(relative(ROOT, path), readFileSync(path, "utf8")),
    );
    expect(found).toEqual([]);
  });
});
