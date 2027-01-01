import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { sitemapEntries } from "@/lib/seo/sitemap";
import { Route as llms } from "@/routes/llms[.]txt";
import { Route as mcpCard } from "@/routes/[.]well-known.mcp[.]json";
import { Route as webMcp } from "@/routes/[.]well-known.web-mcp[.]json";

/**
 * Lovable hosting serves a file in public/ with no CORS header and no cache
 * lifetime, and reads no header file from this repository. So the files other
 * sites read are server routes, and pages take their media from src/assets,
 * which the build puts under /assets/ with a one-year cache.
 */
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });

type Handler = (context: { request: Request }) => Response;
const handlers = (route: unknown) =>
  (route as { options: { server: { handlers: Record<string, Handler> } } })
    .options.server.handlers;

describe("files the host serves", () => {
  it.each([
    ["/llms.txt", llms, "text/plain"],
    ["/.well-known/mcp.json", mcpCard, "application/json"],
    ["/.well-known/web-mcp.json", webMcp, "application/json"],
  ])(
    "%s can be read from another site and cached",
    async (path, route, type) => {
      const request = new Request(`https://myhealthcheckup.co.uk${path}`);
      const response = handlers(route)["GET"]!({ request });
      expect(response.headers.get("access-control-allow-origin")).toBe("*");
      expect(response.headers.get("cache-control")).toBe(
        "public, max-age=3600",
      );
      expect(response.headers.get("content-type")).toContain(type);
      const body = await response.text();
      expect(body.length).toBeGreaterThan(500);
      if (type === "application/json") JSON.parse(body);
      const head = handlers(route)["HEAD"]!({
        request: new Request(request, { method: "HEAD" }),
      });
      expect(await head.text()).toBe("");
      // The host answers with a file in public/ before it asks the server.
      expect(existsSync(`public${path}`)).toBe(false);
    },
  );

  it("the guide for AI readers names only pages a search engine may list", async () => {
    // It named a page that only redirects and a tool that is closed to
    // visitors until 01/01/2027.
    const text = await handlers(llms)["GET"]!({
      request: new Request("https://myhealthcheckup.co.uk/llms.txt"),
    }).text();
    const listed = new Set(sitemapEntries([]).map(({ path }) => path));
    const named = [...text.matchAll(/\]\((\/[^)]*)\)/g)].map((m) => m[1]!);
    expect(named.length).toBeGreaterThan(25);
    expect(named.filter((path) => !listed.has(path))).toEqual([]);
  });

  it("no header file promises what the host does not do", () => {
    expect(existsSync("public/_headers")).toBe(false);
    expect(existsSync("vercel.json")).toBe(false);
  });

  it("no page takes its media from public/", () => {
    // Fixed addresses that browsers and social networks ask for, and the
    // small picture shown when there is no other.
    const fixed =
      /^\/(?:og-image\.png|favicon\.png|icon-\d+\.png|placeholder\.svg)$/;
    const used = walk("src")
      .filter(
        (file) =>
          /\.(?:tsx?|css)$/.test(file) && !/\.test\.|__tests__/.test(file),
      )
      .flatMap((file) =>
        [
          ...readFileSync(file, "utf8").matchAll(
            /["'`(](\/[\w@./-]+\.(?:png|jpe?g|webp|avif|svg|gif|mp4|webm))["'`)]/g,
          ),
        ]
          .map((match) => match[1]!)
          .filter((path) => existsSync(`public${path}`) && !fixed.test(path))
          .map((path) => `${file}: ${path}`),
      );
    expect(used).toEqual([]);
  });

  it("keeps no picture or film in public/ that nothing names", () => {
    // 71 of them, 28.7 MB, went out with every build until 01/01/2027. The
    // folders of provider pictures stay for stored rows and older emails.
    const text = ["src", "scripts", "supabase/functions"]
      .flatMap(walk)
      .filter((file) => /\.(?:tsx?|mjs|css|json)$/.test(file))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    const unnamed = ["images", "assets", "videos"]
      .map((folder) => join("public", folder))
      .filter((folder) => existsSync(folder))
      .flatMap(walk)
      .filter((file) => !text.includes(`/${basename(file)}`));
    expect(unnamed).toEqual([]);
  });
});
