// @vitest-environment node
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, relative } from "node:path";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/supabase/vite";
import type { ResolvedConfig } from "vite";
import { expect, it } from "vitest";

/**
 * supabase/functions/mcp/index.ts is built from src/lib/mcp and everything that
 * imports, by the plugin in vite.config.ts. Supabase deploys the committed
 * file, so a change to a shared helper leaves the live assistant tools behind
 * until someone builds. The build check says so on GitHub. This says it
 * before the push, with the same plugin and no build: under a second.
 */
it("the committed assistant tools bundle is what its source builds", async () => {
  // The plugin writes only inside the project.
  const folder = "node_modules/.cache/mcp-bundle-check";
  const root = process.cwd();
  mkdirSync(join(root, folder), { recursive: true });
  try {
    const plugin = mcpPlugin({ functionsDir: relative(root, folder) }) as {
      configResolved: (config: Partial<ResolvedConfig>) => Promise<void>;
    };
    await plugin.configResolved({
      root,
      base: "/",
      envDir: root,
      envPrefix: "VITE_",
      resolve: {
        alias: [{ find: "@", replacement: join(root, "src") }],
      } as ResolvedConfig["resolve"],
    });
    const built = readFileSync(join(root, folder, "mcp/index.ts"), "utf8");
    expect(built.length).toBeGreaterThan(10_000);
    expect(
      built === readFileSync("supabase/functions/mcp/index.ts", "utf8"),
      "supabase/functions/mcp/index.ts is out of date: run `npx vite build` and commit the file",
    ).toBe(true);
  } finally {
    rmSync(join(root, folder), { recursive: true, force: true });
  }
}, 30_000);
