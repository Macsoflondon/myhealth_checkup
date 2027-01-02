import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { AI_TOOL_COMPANY } from "@/lib/ai/ai-consent";

/**
 * A visitor's page reads listings from the database. It never asks an edge
 * function to fetch a provider's website: that let anyone send requests to a
 * provider from our addresses, and it showed text and prices the price sync
 * had not stored. A fetch of a provider's site starts from a schedule, or
 * from an admin action in Crux Control that asks first.
 */
const ROOT = process.cwd();
const FUNCTIONS = join(ROOT, "supabase/functions");
const SRC = join(ROOT, "src");

/** Functions that fetch a provider's website, by folder name. */
const FETCHES_PROVIDERS =
  /^(mhc-|scrape-|apify-)|scrap|firecrawl|rescrape|website-data|kit-images|randox-images|image-sync|update-provider-tests|sync-apify/;

/**
 * Admin actions that start one. Each is reachable only from Crux Control,
 * behind the admin role and two-step sign-in, and each function checks its
 * caller again.
 */
const ADMIN_ACTIONS: Record<string, string> = {
  "src/api/supabase/runLog.api.ts": "scrape-and-verify",
  "src/pages/AdminScraperDashboardPage.tsx": "scrape-popular-tests",
  "src/hooks/os/use-alerts.ts": "scraper-health-check",
};

const providerFetchers = readdirSync(FUNCTIONS, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && FETCHES_PROVIDERS.test(entry.name))
  .map((entry) => entry.name);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) &&
      !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)
      ? [path]
      : [];
  });
}

const UNREAD = "a name this guard cannot read";
/** The callers that take a name from their own callers, and what they hold. */
const TAKES_A_NAME: Record<string, RegExp> = {
  // The shared caller: edgeInvoke("name") is read where it is used.
  "src/lib/edgeInvoke.ts": /export async function edgeInvoke/,
  "src/api/supabase/os.api.ts": /const FUNCTION = "os-plugins"/,
  // The AI tools' caller: its name is typed as one of the tools in
  // AI_TOOL_COMPANY, and none of those fetches a provider's website (below).
  "src/lib/ai/invoke-ai-tool.ts":
    /export async function invokeAiTool<T = unknown>\(\s*tool: AiTool,/,
};

/** The function named by each invoke(), edgeInvoke() or /functions/v1/ use. */
function functionsCalled(source: string): string[] {
  const names: string[] = [];
  for (const match of source.matchAll(/functions\s*\.\s*invoke|edgeInvoke/g)) {
    let at = match.index + match[0].length;
    const skipSpace = () => {
      while (/\s/.test(source[at] ?? "")) at++;
    };
    skipSpace();
    if (source[at] === "<") {
      // The type arguments, which may span lines and nest.
      let depth = 0;
      for (; at < source.length; at++) {
        if (source[at] === "<") depth++;
        else if (source[at] === ">" && source[at - 1] !== "=") depth--;
        if (depth === 0) break;
      }
      at++;
      skipSpace();
    }
    if (source[at] !== "(") continue;
    at++;
    skipSpace();
    const literal = /^["'`]([a-z0-9-]+)["'`/]/.exec(source.slice(at, at + 80));
    // A name held in a constant or handed in cannot be read here.
    names.push(literal?.[1] ?? UNREAD);
  }
  for (const match of source.matchAll(/\/functions\/v1\/(\$\{|[a-z0-9-]+)/g))
    names.push(match[1] === "${" ? UNREAD : match[1]!);
  return names;
}

const calls = sourceFiles(SRC).flatMap((path) => {
  const file = relative(ROOT, path).replaceAll("\\", "/");
  return functionsCalled(readFileSync(path, "utf8")).map((name) => ({
    file,
    name,
  }));
});

describe("fetches of a provider's website", () => {
  it("finds the functions and the calls", () => {
    expect(providerFetchers).toContain("mhc-shopify-sync");
    expect(providerFetchers).toContain("popular-test-website-data");
    // Calls written over several lines, with type arguments, are found too.
    expect(calls).toContainEqual({
      file: "src/api/supabase/runLog.api.ts",
      name: "scrape-and-verify",
    });
    expect(calls.length).toBeGreaterThan(20);
  });

  it("never start from a visitor's page", () => {
    const started = calls.filter(({ name }) => providerFetchers.includes(name));
    expect(
      started.filter(({ file, name }) => ADMIN_ACTIONS[file] !== name),
    ).toEqual([]);
  });

  it("always name the function where the call is, so that the rule above can read it", () => {
    expect(functionsCalled("supabase.functions.invoke(FN)")).toEqual([UNREAD]);
    expect(functionsCalled("fetch(`${base}/functions/v1/${name}`)")).toEqual([
      UNREAD,
    ]);
    const unread = calls
      .filter(({ name }) => name === UNREAD)
      .map(({ file }) => file);
    expect([...new Set(unread)].sort()).toEqual(
      Object.keys(TAKES_A_NAME).sort(),
    );
    for (const [file, holds] of Object.entries(TAKES_A_NAME))
      expect(readFileSync(join(ROOT, file), "utf8"), file).toMatch(holds);
  });

  it("lets the AI tools' caller name no function that fetches a provider", () => {
    const tools = Object.keys(AI_TOOL_COMPANY);
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.filter((name) => providerFetchers.includes(name))).toEqual([]);
    expect(tools.filter((name) => FETCHES_PROVIDERS.test(name))).toEqual([]);
  });

  it("lists only admin actions that still exist", () => {
    for (const [file, name] of Object.entries(ADMIN_ACTIONS))
      expect(calls).toContainEqual({ file, name });
  });
});
