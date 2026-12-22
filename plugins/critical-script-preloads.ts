import type { Plugin } from "vite";

/** Vite's hashed React runtime chunk, rather than similarly named packages. */
function isReactRuntimePreload(fileName: string): boolean {
  return /(?:^|\/)react-[A-Za-z0-9_-]{8}\.m?js$/.test(fileName);
}

export function retainCriticalStaticImports(
  imports: readonly string[],
): string[] {
  return imports.filter(isReactRuntimePreload);
}

/**
 * TanStack Start serialises each route's chunk first, followed by its static
 * imports. Keep that chunk and React, but leave every other part of the module
 * untouched. No browser import statement or dynamic-import preload map changes.
 */
export function filterStartManifestPreloads(source: string): string {
  return source.replace(
    /preloads:\s*\[([^\]]*)\]/g,
    (block, assetList: string) => {
      try {
        const parsed: unknown = JSON.parse(`[${assetList}]`);
        if (
          !Array.isArray(parsed) ||
          !parsed.every((asset) => typeof asset === "string")
        )
          return block;
        const assets = parsed as string[];
        const filtered = assets.filter(
          (asset, index) => index === 0 || isReactRuntimePreload(asset),
        );
        return `preloads: ${JSON.stringify(filtered)}`;
      } catch {
        return block;
      }
    },
  );
}

export function criticalScriptPreloads(): Plugin {
  return {
    name: "myhealth-critical-script-preloads",
    enforce: "post",
    applyToEnvironment(environment) {
      return environment.name === "ssr";
    },
    transform(code, id) {
      if (
        !id.includes("tanstack-start-manifest:v") ||
        !code.includes("export const tsrStartManifest")
      )
        return null;
      return { code: filterStartManifestPreloads(code), map: null };
    },
  };
}
