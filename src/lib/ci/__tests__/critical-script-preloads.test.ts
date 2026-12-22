import { describe, expect, it } from "vitest";
import {
  filterStartManifestPreloads,
  retainCriticalStaticImports,
} from "../../../../plugins/critical-script-preloads";

describe("retainCriticalStaticImports", () => {
  it("keeps only the hashed React runtime among static import preload hints", () => {
    expect(
      retainCriticalStaticImports([
        "assets/react-Od-laFSK.js",
        "assets/createServerFn-96VQlEbK.js",
        "assets/client-aYycPXTy.js",
        "assets/subcategoryMap-Ck4STYH-.js",
      ]),
    ).toEqual(["assets/react-Od-laFSK.js"]);
  });

  it("accepts a hashed React chunk at the bundle root and an mjs extension", () => {
    expect(
      retainCriticalStaticImports([
        "react-Ab3_def4.mjs",
        "assets/react-dom-client.js",
        "assets/not-react-abc.js",
      ]),
    ).toEqual(["react-Ab3_def4.mjs"]);
  });

  it("does not mutate the supplied import list", () => {
    const imports = ["assets/react-abc.js", "assets/icons-def.js"];
    retainCriticalStaticImports(imports);
    expect(imports).toEqual(["assets/react-abc.js", "assets/icons-def.js"]);
  });
});

describe("filterStartManifestPreloads", () => {
  it("keeps each route chunk and React while removing other early hints", () => {
    const source = `export const tsrStartManifest = () => ({ routes: {
      __root__: { preloads: [
        "/assets/index-DDIEoETz.js",
        "/assets/react-Od-laFSK.js",
        "/assets/client-aYycPXTy.js"
      ], scripts: [{ attrs: { async: !0, src: "/assets/index-DDIEoETz.js" } }] },
      "/": { preloads: [
        "/assets/routes-CbCqud1j.js",
        "/assets/play-BZCmyF8m.js",
        "/assets/hero-slides-C9HhAFyq.js"
      ], children: void 0 }
    } })`;

    const filtered = filterStartManifestPreloads(source);
    expect(filtered).toContain(
      `preloads: ["/assets/index-DDIEoETz.js","/assets/react-Od-laFSK.js"]`,
    );
    expect(filtered).toContain(`preloads: ["/assets/routes-CbCqud1j.js"]`);
    expect(filtered).toContain("children: void 0");
    expect(filtered).toContain("async: !0");
    expect(filtered).not.toContain("/assets/hero-slides-C9HhAFyq.js");
  });

  it("leaves malformed or non-string preload metadata unchanged", () => {
    const malformed = "preloads: [broken";
    const nonString = "preloads: [void 0]";
    expect(filterStartManifestPreloads(malformed)).toBe(malformed);
    expect(filterStartManifestPreloads(nonString)).toBe(nonString);
  });
});
