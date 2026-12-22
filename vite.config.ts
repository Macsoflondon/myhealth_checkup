// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/supabase/vite";
import type { IncomingMessage } from "node:http";
import type { Plugin } from "vite";
import { articleImageVariants } from "./plugins/article-image-variants";
import { criticalScriptPreloads } from "./plugins/critical-script-preloads";
import { visualizer } from "rollup-plugin-visualizer";

const isClientAbortError = (error: unknown): boolean =>
  error instanceof Error &&
  (/^aborted$/i.test(error.message) ||
    error.name === "AbortError" ||
    (error as { code?: unknown }).code === "ECONNRESET" ||
    /abortIncoming|socketOnClose/.test(error.stack ?? ""));

function clientAbortBoundary(): Plugin {
  const attachErrorBoundary = (request: IncomingMessage) => {
    request.on("error", (error) => {
      if (isClientAbortError(error)) return;
      console.error(error);
    });
  };

  return {
    name: "myhealth-client-abort-boundary",
    configureServer(server) {
      // Node emits abortIncoming on the IncomingMessage itself. Register before
      // Vite's request handler so a closed browser tab cannot become an
      // uncaught process error or a false blank-screen report.
      server.httpServer?.prependListener("request", attachErrorBoundary);
    },
    configurePreviewServer(server) {
      server.httpServer?.prependListener("request", attachErrorBoundary);
    },
  };
}
export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
    // src/client.tsx: the default client entry, with hydration deferred until
    // after the first paint.
    client: { entry: "client" },
  },
  vite: {
    // Changes with every build: src/server.ts keys its stored pages on it, so
    // a publish never answers with a page that points at the previous assets.
    define: {
      __MHC_BUILD_ID__: JSON.stringify(Date.now().toString(36)),
    },
    plugins: [
      articleImageVariants(),
      clientAbortBoundary(),
      criticalScriptPreloads(),
      // Bundle analysis on demand: ANALYZE=/tmp/stats bunx vite build
      ...(process.env["ANALYZE"]
        ? [
            {
              ...(visualizer({
                template: "raw-data",
                filename: `${process.env["ANALYZE"]}.json`,
                gzipSize: true,
              }) as Plugin),
              // The browser bundle only; the server build would overwrite it.
              applyToEnvironment: (environment) =>
                environment.name === "client",
            } satisfies Plugin,
          ]
        : []),
      mcpPlugin(),
      // Anonymous, read-only catalogue server: supabase/functions/mcp-public
      mcpPlugin({
        mcpEntry: "src/lib/mcp/public.ts",
        functionName: "mcp-public",
      }),
    ],
    // react-helmet-async ships CommonJS; bundle it so named exports interop under SSR.
    ssr: { noExternal: ["react-helmet-async"] },
    // react-helmet-async pulls these in lazily; without pre-bundling them up front
    // Vite re-optimises mid-session and force-reloads the page while React is
    // rendering, which surfaces as "resolveDispatcher().use of null" + blank screen.
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "@tanstack/router-core",
        "@tanstack/router-core/isServer",
        "@tanstack/router-core/ssr/client",
        "seroval",
        "react-helmet-async",
        "invariant",
        "react-fast-compare",
        "shallowequal",
      ],
    },
    // NOTE: no manual vendor chunking. The previous hand-rolled manualChunks
    // grouping mis-assigned React itself into the "vendor-charts" chunk under
    // Rolldown, so every route — including "/" — modulepreloaded a 106 KB
    // chart bundle it never rendered. Rolldown's automatic splitting keeps
    // shared code in the entry graph and route-only code in route chunks.
  },
});
