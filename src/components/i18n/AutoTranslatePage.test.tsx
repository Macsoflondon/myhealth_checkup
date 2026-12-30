import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { AutoTranslatePage } from "./AutoTranslatePage";

const invoke = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ signedIn: true }));
const place = vi.hoisted(() => ({ pathname: "/find-test" }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke },
    auth: {
      getSession: async () => ({
        data: { session: session.signedIn ? { user: { id: "u" } } : null },
      }),
    },
  },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "fr" } }),
}));
vi.mock("@/lib/router-compat", () => ({
  useLocation: () => place,
}));

const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

describe("AutoTranslatePage", () => {
  beforeEach(() => {
    localStorage.clear();
    session.signedIn = true;
    place.pathname = "/find-test";
    invoke.mockReset().mockResolvedValue({ data: { translations: {} } });
  });

  it("never sends what a person types or picks", async () => {
    render(
      <>
        <p>A heading only this test uses, number one</p>
        <label>
          Tell us more
          <textarea
            defaultValue="I feel tired and my periods are irregular"
            placeholder="Describe how you feel today"
          />
        </label>
        <select defaultValue="b">
          <option value="a">Pregnancy option</option>
          <option value="b">Menopause option</option>
        </select>
        <div contentEditable suppressContentEditableWarning>
          Notes about my diagnosis
        </div>
        <AutoTranslatePage />
      </>,
    );
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    const sent = JSON.stringify(invoke.mock.calls);
    expect(sent).toContain("A heading only this test uses, number one");
    // The placeholder is the page's own wording and may be translated.
    expect(sent).toContain("Describe how you feel today");
    expect(sent).not.toMatch(/tired|periods|Pregnancy|Menopause|diagnosis/);
  });

  it("sends nothing from an admin or account page", async () => {
    for (const pathname of ["/control/soc-watch", "/admin/login", "/portal"]) {
      place.pathname = pathname;
      const view = render(
        <>
          <p>owner@example.test opened incident 42, page {pathname}</p>
          <AutoTranslatePage />
        </>,
      );
      await settle();
      view.unmount();
    }
    expect(invoke).not.toHaveBeenCalled();
  });

  it("does not ask the function for a signed-out visitor", async () => {
    session.signedIn = false;
    render(
      <>
        <p>A heading only this test uses, number two</p>
        <AutoTranslatePage />
      </>,
    );
    await settle();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("asks once for a string the function did not translate", async () => {
    invoke.mockResolvedValue({ error: new Error("refused"), data: null });
    const view = render(
      <>
        <p>A heading only this test uses, number three</p>
        <AutoTranslatePage />
      </>,
    );
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(1));
    // A change to the page starts another sweep.
    view.rerender(
      <>
        <p>A heading only this test uses, number three</p>
        <span>—</span>
        <AutoTranslatePage />
      </>,
    );
    await new Promise((resolve) => setTimeout(resolve, 400));
    const asked = invoke.mock.calls.flatMap(
      ([, options]) => (options as { body: { texts: string[] } }).body.texts,
    );
    expect(
      asked.filter((t) => t === "A heading only this test uses, number three"),
    ).toHaveLength(1);
  });

  it("sends the page's own words and never a visitor's", async () => {
    render(
      <>
        <p>An unusual heading for this page</p>
        <div data-no-translate="true">
          <p>I feel very tired and my mother has diabetes</p>
          <button title="A private title">Private words</button>
        </div>
        <AutoTranslatePage />
      </>,
    );
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    const sent = JSON.stringify(invoke.mock.calls);
    expect(sent).toContain("An unusual heading for this page");
    expect(sent).not.toMatch(/tired|diabetes|[Pp]rivate/);
  });

  it("finds no screen that repeats a visitor's words unmarked", () => {
    // A page that quotes what the visitor typed ("No tests matched ...")
    // shows it inside data-no-translate. An opening quote mark followed
    // straight by a value is one that is not marked.
    const screens = sourceFiles(join(process.cwd(), "src")).filter((path) =>
      path.endsWith(".tsx"),
    );
    expect(screens.length).toBeGreaterThan(300);
    const unmarked = screens.filter((path) =>
      /(?:&ldquo;|&lsquo;|\u201c|\u2018)\s*\{(?!\/\*)/.test(
        readFileSync(path, "utf8"),
      ),
    );
    expect(unmarked.map((path) => relative(process.cwd(), path))).toEqual([]);
  });
});

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(test|spec)\.tsx?$/.test(entry.name) ? [] : [path];
  });
}
