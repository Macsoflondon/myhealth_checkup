/**
 * The privacy policy promises explicit consent before the site uses health
 * words. Until 01/01/2027 the test finder, the gap detector and the site
 * assistant sent them to an AI company after a notice alone. This guard finds
 * everything that can reach an AI company, and fails when a page calls it
 * without the check in src/lib/ai/ai-consent.ts.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { describe, expect, it } from "vitest";
import { AI_TOOL_COMPANY } from "@/lib/ai/ai-consent";

const read = (file: string) => readFileSync(file, "utf8");
const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\/|(?<![:"'])\/\/.*$/gm, " ");
const sources = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((file) => join(dir, file).replaceAll("\\", "/"))
    .filter(
      (file) =>
        /\.tsx?$/.test(file) &&
        !/\.(?:test|spec)\.|__tests__|\.gen\.|src\/test\//.test(file),
    );

const AI_HOSTS =
  /ai\.gateway\.lovable\.dev|api\.anthropic\.com|generativelanguage\.googleapis\.com/;

const resolve = (from: string, path: string): string | undefined => {
  const at = path.startsWith("@/")
    ? join("src", path.slice(2))
    : normalize(join(dirname(from), path));
  return [at, `${at}.ts`, `${at}.tsx`, join(at, "index.ts")].find((file) =>
    /\.tsx?$/.test(file) ? existsSync(file) : false,
  );
};

/** True when a file, or anything it loads, names an AI company's address. */
const reachesAi = (file: string, seen = new Set<string>()): boolean => {
  if (seen.has(file)) return false;
  seen.add(file);
  const source = withoutComments(read(file));
  if (AI_HOSTS.test(source)) return true;
  return [...source.matchAll(/(?:from|import)\s*\(?\s*"([.@][^"]*)"/g)].some(
    ([, path]) => {
      const next = resolve(file, path!);
      return next !== undefined && reachesAi(next, seen);
    },
  );
};

/** AI functions that get no words of a visitor, and why. */
const NOT_A_VISITORS_WORDS: Record<string, string> = {
  translate: "the text of the page, without forms, account pages or the chat",
  "ai-test-mapper": "the catalogue's test names and biomarkers, for an admin",
  "os-plugins": "Crux Control's own figures, for an admin",
};
const ASSISTANT_ROUTE = "/api/public/assistant";

const functions = readdirSync("supabase/functions", { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
  .map(({ name }) => name)
  .filter((name) => existsSync(`supabase/functions/${name}/index.ts`));

/** Files that name an AI tool as a word and send nothing. */
const ONLY_NAMES = [
  "src/components/common/SiteBreadcrumb.tsx",
  "src/lib/admin/function-call-logs.ts",
];
const SENDS = /\.\s*invoke\b|\bedgeInvoke\b|\bfetch\s*\(|\bsendBeacon\b/;

/** What is wrong with how a file calls the AI tools, if anything. */
const faults = (file: string, text: string): string[] => {
  const source = withoutComments(text);
  const found: string[] = [];
  for (const tool of Object.keys(AI_TOOL_COMPANY)) {
    if (ONLY_NAMES.includes(file) && !SENDS.test(source)) continue;
    // Each mention must be the first argument of invokeAiTool.
    const rest = source.replace(
      new RegExp(`\\binvokeAiTool\\b[^()]*\\(\\s*"${tool}"`, "g"),
      "",
    );
    // A link to the page "/blood-test-analysis" is no call.
    if (new RegExp(`["'\`]${tool}["'\`]|functions/v1/${tool}\\b`).test(rest))
      found.push(`${file}: ${tool} is not called through invokeAiTool`);
  }
  if (
    source.includes(ASSISTANT_ROUTE) &&
    (!/=\s*aiToolFetch\("anthropic"\)/.test(source) || SENDS.test(source))
  )
    found.push(`${file}: ${ASSISTANT_ROUTE} is not called through aiToolFetch`);
  return found;
};

describe("every AI tool asks before it sends", () => {
  it("knows each function that reaches an AI company", () => {
    const reach = functions.filter((name) =>
      reachesAi(`supabase/functions/${name}/index.ts`),
    );
    expect(reach.sort()).toEqual(
      [
        ...Object.keys(AI_TOOL_COMPANY),
        ...Object.keys(NOT_A_VISITORS_WORDS),
      ].sort(),
    );
  });

  it("knows each route and server function of the site that reaches one", () => {
    const entries = sources("src").filter(
      (file) =>
        file.startsWith("src/routes/api/") || /\.functions\.ts$/.test(file),
    );
    expect(entries.length).toBeGreaterThan(5);
    expect(entries.filter((file) => reachesAi(file))).toEqual([
      "src/routes/api/public/assistant.ts",
    ]);
  });

  it("calls each one through the check", () => {
    // Crux Control's count of replies with words left out names each tool as
    // the job type of its log rows. It reads the log and sends nothing.
    const LOG_READER = "src/lib/admin/ai-left-out.ts";
    expect(read(LOG_READER)).not.toMatch(/\binvoke\s*\(|\bfetch\s*\(/);
    const called = sources("src").filter(
      (file) =>
        // The list of tools, and the route that answers, call nothing.
        file !== "src/lib/ai/ai-consent.ts" &&
        file !== "src/routes/api/public/assistant.ts" &&
        file !== LOG_READER,
    );
    expect(called.flatMap((file) => faults(file, read(file)))).toEqual([]);
  });

  it("the check comes before the request", () => {
    const consent = withoutComments(read("src/lib/ai/ai-consent.ts"));
    expect(consent).toMatch(
      /requireAiConsent\(company\);\s*return fetch\(input, init\);/,
    );
    expect(consent.match(/\bfetch\(/g)).toHaveLength(1);
    const invoke = withoutComments(read("src/lib/ai/invoke-ai-tool.ts"));
    expect(invoke).toMatch(
      /requireAiConsent\(AI_TOOL_COMPANY\[tool\]\);\s*return supabase\.functions\.invoke/,
    );
  });

  it("only the box on the page gives the agreement", () => {
    expect(
      sources("src").filter((file) =>
        /\bsetAiConsent\(/.test(withoutComments(read(file))),
      ),
    ).toEqual([
      "src/components/ai/ai-consent-box.tsx",
      "src/lib/ai/ai-consent.ts",
    ]);
  });

  it("the privacy page says so", () => {
    expect(
      read("src/components/compliance/PrivacyPolicy.tsx").replace(/\s+/g, " "),
    ).toContain(
      "Each tool below asks you to agree before it sends anything, except page translation.",
    );
  });

  it.each([
    'await supabase.functions.invoke("ai-human-context", { body })',
    'await supabase.functions.invoke<Answer>(\n  "hidden-gap-detector",\n  { body },\n)',
    'await edgeInvoke("blood-test-analysis", body)',
    'const NAME = "ai-human-context";\nsupabase.functions.invoke(NAME)',
    "fetch(`${url}/functions/v1/ai-human-context`, init)",
    'fetch("/api/public/assistant", init)',
    'new DefaultChatTransport({ api: "/api/public/assistant" })',
    'invokeAiTool("ai-human-context", a);\nsupabase.functions.invoke("ai-human-context", b)',
  ])("sees a caller without the check: %s", (source) => {
    expect(faults("src/new-tool.ts", source)).toHaveLength(1);
  });

  it("accepts a caller with the check", () => {
    expect(
      faults(
        "src/new-tool.ts",
        'await invokeAiTool<Answer>(\n  "ai-human-context",\n  { body },\n)',
      ),
    ).toEqual([]);
  });
});
