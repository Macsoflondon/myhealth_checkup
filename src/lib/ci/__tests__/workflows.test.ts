import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Holds the GitHub workflows to the repository they run in. The review of
 * 30/12/2026 found a deploy job that had failed on every push for a month,
 * steps that could not fail, and jobs that installed other versions than the
 * ones in bun.lock.
 */
const DIR = ".github/workflows";
const workflows = readdirSync(DIR)
  .filter((file) => /\.ya?ml$/.test(file))
  .map((file) => {
    const text = readFileSync(join(DIR, file), "utf8");
    // What GitHub acts on, without the comments.
    return { file, text, code: text.replace(/^\s*#.*$/gm, "") };
  });
const naming = (pattern: RegExp) =>
  workflows.filter(({ code }) => pattern.test(code)).map(({ file }) => file);

describe("GitHub workflows", () => {
  it("finds the workflows", () => {
    expect(workflows.length).toBeGreaterThan(5);
  });

  it("none publishes the site: Lovable does", () => {
    // `.output/public` has no HTML file, so a static publish is a site where
    // every page is a 404.
    expect(naming(/wrangler|pages deploy|vercel|CLOUDFLARE_/i)).toEqual([]);
  });

  it("names only scripts and workflows that exist", () => {
    const missing = workflows.flatMap(({ file, text }) =>
      [
        ...text.matchAll(
          /(?:scripts|tests|supabase|src|\.github)\/[\w./-]+\.(?:mjs|sh|ts|tsx|sql|yml|py)\b/g,
        ),
        ...text.matchAll(/(?<=^\s*#.*)\b[\w-]+\.yml\b/gm),
      ]
        .map(([path]) => (path.includes("/") ? path : `${DIR}/${path}`))
        .filter((path) => !existsSync(path))
        .map((path) => `${file}: ${path}`),
    );
    expect(missing).toEqual([]);
  });

  it("sets up one supported Node version, and 22 at the lowest", () => {
    // Under 20 the Supabase client throws at start: it needs the WebSocket
    // that Node has built in from version 22.
    const versions = workflows.flatMap(({ file, code }) =>
      [...code.matchAll(/node-version:\s*"?([^"\s}]+)"?/g)].map(
        (match) => `${file}: ${match[1]}`,
      ),
    );
    expect(versions.length).toBeGreaterThan(5);
    expect(versions.filter((entry) => !entry.endsWith(": 22"))).toEqual([]);
    const without = workflows
      .filter(({ code }) => /setup-bun/.test(code))
      .filter(({ code }) => !/setup-node/.test(code))
      .map(({ file }) => file);
    expect(without).toEqual([]);
  });

  it("installs exactly what bun.lock names, with one version of bun", () => {
    const bun = workflows.flatMap(({ file, code }) =>
      [...code.matchAll(/bun-version:\s*"?([^"\s}]+)"?/g)].map(
        (match) => `${file}: ${match[1]}`,
      ),
    );
    expect(bun.length).toBeGreaterThan(5);
    expect(bun.filter((entry) => !entry.endsWith(": 1.4.4"))).toEqual([]);
    const loose = workflows.flatMap(({ file, code }) =>
      code
        .split("\n")
        .filter((line) =>
          /\b(?:bun|npm|yarn|pnpm) (?:install|ci|i)\b/.test(line),
        )
        .filter((line) => !/bun install --frozen-lockfile/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(loose).toEqual([]);
    const hashed = workflows.flatMap(({ code }) =>
      [...code.matchAll(/hashFiles\(([^)]*)\)/g)].flatMap((match) =>
        [...match[1]!.matchAll(/'([^']+)'/g)].map((name) => name[1]!),
      ),
    );
    expect(hashed.length).toBeGreaterThan(0);
    expect(hashed.filter((name) => !existsSync(name))).toEqual([]);
  });

  it("Dependabot updates the lockfile the repository has", () => {
    const config = readFileSync(".github/dependabot.yml", "utf8");
    const named = [...config.matchAll(/package-ecosystem:\s*"?([\w-]+)"?/g)]
      .map((match) => match[1])
      .sort();
    expect(existsSync("bun.lock")).toBe(true);
    expect(existsSync("package-lock.json")).toBe(false);
    expect(named).toEqual(["bun", "github-actions"]);
  });

  it("package.json lists nothing that no file uses", () => {
    // Used by name only: a tool's own file, a plugin, or types.
    const byName = new Set([
      // `bun run` and the scripts call these by their command.
      "eslint",
      "prettier",
      "typescript",
      "tsx",
      // eslint-plugin-prettier's own set of rules loads it.
      "eslint-config-prettier",
      // vitest finds these: `environment: "jsdom"` and --coverage.
      "jsdom",
      "@vitest/coverage-v8",
      // Lovable's Vite set-up loads both.
      "nitro",
      "@tailwindcss/vite",
      // Types.
      "@types/node",
      "@types/react",
      "@types/react-dom",
      // A peer that Testing Library needs.
      "@testing-library/dom",
    ]);
    const list = JSON.parse(readFileSync("package.json", "utf8")) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory()
          ? walk(join(dir, entry.name))
          : /\.(?:[mc]?[jt]sx?|css)$/.test(entry.name)
            ? [join(dir, entry.name)]
            : [],
      );
    const text = [
      ...["src", "scripts", "tests", "plugins"].flatMap(walk),
      ...readdirSync(".").filter((file) => /\.config\.[jt]s$/.test(file)),
    ]
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    const unused = Object.keys({
      ...list.dependencies,
      ...list.devDependencies,
    }).filter(
      (name) =>
        !byName.has(name) &&
        !["'", '"'].some(
          (quote) =>
            text.includes(`${quote}${name}${quote}`) ||
            text.includes(`${quote}${name}/`),
        ),
    );
    expect(unused).toEqual([]);
  });

  it("documents name only workflows and scripts that exist", () => {
    // A compliance document pointed at scripts/audit.sh, which always passed.
    const named = readFileSync("docs/CYBER_ESSENTIALS.md", "utf8").matchAll(
      /`((?:scripts|\.github)\/[\w./-]+\.\w+)`/g,
    );
    const paths = [...named].map((match) => match[1]!);
    expect(paths).toContain(".github/workflows/dependency-audit.yml");
    expect(paths.filter((path) => !existsSync(path))).toEqual([]);
  });

  it("points no job at a database that does not exist", () => {
    expect(naming(/placeholder\.supabase\.co/)).toEqual([]);
  });

  it("no step hides its own failure", () => {
    // `test -f x || ls` passes whatever is there. Writing a report file for a
    // later upload is the one allowed use: the check itself is another step.
    const checks = {
      file: "checks.sh",
      code: readFileSync("scripts/checks.sh", "utf8"),
    };
    const hidden = [...workflows, checks].flatMap(({ file, code }) =>
      code
        .split("\n")
        .filter((line) =>
          /\|\| *(?:ls|echo|true|exit 0)\b|\|\| *:(?=\s|$)|\bset \+e\b|continue-on-error: *(?!false)/.test(
            line,
          ),
        )
        .filter((line) => !/="?\$\(|bun audit --json/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(hidden).toEqual([]);
  });

  it("gives a secret only to the step that needs it, and the token read access only", () => {
    // A job's own env reaches every step, package installs included. Whether a
    // secret is set may be said there; the secret may not.
    const shared = workflows.flatMap(({ file, code }) =>
      code
        .split("\n")
        .filter((line) => /^ {0,7}\S.*\$\{\{\s*secrets\./.test(line))
        .filter((line) => !/secrets\.\w+ != ''\s*\}\}$/.test(line))
        .map((line) => `${file}: ${line.trim()}`),
    );
    expect(shared).toEqual([]);
    expect(naming(/secrets\.SUPABASE_DB_URL \}\}/)).toEqual([
      "migration-parity.yml",
    ]);
    const loose = workflows
      .filter(({ code }) => !/^permissions:\n {2}contents: read\n/m.test(code))
      .map(({ file }) => file);
    expect(loose).toEqual([]);
    expect(naming(/:\s*write\b|write-all|pull_request_target/)).toEqual([]);
  });

  it("installs no package before a step that holds a secret", () => {
    // A package runs as the job's user: it could put its own psql, node or
    // curl in front of the one that a later step gives the secret to.
    const early = workflows.flatMap(({ file, code }) =>
      code
        .split(/^ {2}(?=[\w-]+:\n {4})/m)
        .filter((job) => {
          const last = job.lastIndexOf("${{ secrets.");
          const installs = job.search(/\bbun install\b|\bbunx\b|\bnpx\b/);
          return installs >= 0 && installs < last;
        })
        .map((job) => `${file}: ${job.split(":")[0]}`),
    );
    expect(early).toEqual([]);
  });

  it("runs no other owner's action before a step that holds a secret", () => {
    // Such an action is named by a tag that its owner can move, and it can put
    // its own node or psql on the path. GitHub's own are `actions/`.
    const early = workflows.flatMap(({ file, code }) =>
      code.split(/^ {2}(?=[\w-]+:\n {4})/m).flatMap((job) => {
        const last = job.lastIndexOf("${{ secrets.");
        return [...job.matchAll(/\buses: (?!actions\/)(\S+)/g)]
          .filter((action) => action.index < last)
          .map((action) => `${file}: ${action[1]}`);
      }),
    );
    expect(early).toEqual([]);
  });

  it("uploads and shows nothing that is not public already", () => {
    // Anyone signed in to GitHub can read a public repository's job logs and
    // artifacts. Each upload is listed here with what makes it safe. A new one
    // needs a line, and with it a look at what the file holds.
    const uploads = workflows.flatMap(({ file, code }) =>
      code
        .split("actions/upload-artifact")
        .slice(1)
        .map((rest) => {
          const step = rest.split(/\n {6}- /)[0]!;
          const path = /\bpath: (?:\|\n)?([\s\S]*?)\n\s*retention-days/.exec(
            step,
          )![1]!;
          return `${file}: ${path.trim().split(/\s+/).join(" ")}`;
        }),
    );
    expect(uploads).toEqual([
      // Read from bun.lock, which is in the repository.
      "dependency-audit.yml: npm-audit-report.json",
      // Public pages, asked for with the public key.
      "e2e.yml: playwright-report/",
      "e2e.yml: test-results/ dev-server.log",
      // Three counts. security-scan-gate.test.ts holds the file to that.
      "security-scan.yml: scan.json",
    ]);
    // So neither of the first two may be given a secret.
    expect(
      naming(/\$\{\{\s*secrets\./).filter((file) =>
        /^(?:e2e|dependency-audit)\./.test(file),
      ),
    ).toEqual([]);
    // Tracing prints each command with its values filled in.
    expect(
      naming(
        /\bset -\w*x|bash -\w*x|xtrace|ACTIONS_STEP_DEBUG|curl [^\n]*-v\b/,
      ),
    ).toEqual([]);
  });

  it("runs its checks through scripts/checks.sh, and every check of it", () => {
    // Three pushes failed in one night on a suite nobody had run before the
    // push. One script holds the commands, so that the two cannot drift.
    const listed = spawnSync("bash", ["scripts/checks.sh", "--list"], {
      encoding: "utf8",
    })
      .stdout.trim()
      .split("\n");
    const script = readFileSync("scripts/checks.sh", "utf8");
    const defined = [...script.matchAll(/^check_([\w-]+)\(\)/gm)].map(
      (match) => match[1]!,
    );
    const called = workflows.flatMap(({ code }) =>
      [...code.matchAll(/bash scripts\/checks\.sh (.+)$/gm)].map(
        (match) => match[1]!,
      ),
    );
    expect(listed.length).toBeGreaterThan(10);
    expect([...defined].sort()).toEqual([...listed].sort());
    expect([...new Set(called)].sort()).toEqual([...listed].sort());

    // What a workflow may still run by itself.
    const own = [
      // It tests the rule beside the step that uses it. `unit` runs it too.
      "npx vitest run src/lib/ci/__tests__/migration-parity.test.ts",
      // These need a secret, or the browsers and the server of their job.
      "node scripts/check-remote-migration-parity.mjs",
      "node scripts/check-types-match-live.mjs",
      "REQUIRE_SB_SECRET=1 node scripts/check-supabase-service-key.mjs",
      'node scripts/check-security-scan.mjs scan.json "$RUNNER_TEMP/stored-scan.json"',
      "node scripts/browser-test-verdict.mjs bunx playwright test --project=${{ matrix.project }}",
    ];
    const beside = workflows.flatMap(({ file, code }) =>
      code
        .split("\n")
        .map((line) => line.trim().replace(/^(?:- )?run: /, ""))
        .filter((line) =>
          /^(?:\w+=\S+ )?(?:npx|node|deno|npm|bash|bun run|bunx)\s(?!scripts\/checks\.sh )/.test(
            line,
          ),
        )
        .filter((line) => !own.includes(line))
        .map((line) => `${file}: ${line}`),
    );
    expect(beside).toEqual([
      "e2e.yml: bun run dev > dev-server.log 2>&1 &",
      "e2e.yml: bunx playwright install --with-deps chromium",
    ]);
  });

  it("runs every SQL file that holds tests", () => {
    // The loop runs each run-*.sh. A test file that none of them names would
    // be read by nobody, and a runner that goes would leave its file behind.
    const folder = "scripts/sql-tests";
    const files = readdirSync(folder);
    const runners = files
      .filter((file) => /^run-.*\.sh$/.test(file))
      .map((file) => readFileSync(join(folder, file), "utf8"))
      .join("\n");
    const tests = files.filter((file) => file.endsWith(".test.sql"));
    expect(tests.length).toBeGreaterThan(30);
    expect(
      tests.filter((file) => {
        if (runners.includes(file)) return false;
        // for name in a b c; do ... "${name}.test.sql"
        const name = file.replace(".test.sql", "");
        return !new RegExp(
          `^\\s*for \\w+ in [^\\n]*\\b${name}\\b[^\\n]*; do$`,
          "m",
        ).test(runners);
      }),
    ).toEqual([]);
  });

  it("asks the whole database its rules, on every pull request and on main", () => {
    // Only the whole schema can say that no function is open to everyone and
    // that every table a visitor may read has row level security. Until
    // 01/01/2027 one developer's machine ran the script that asks.
    const checks = workflows.find(({ file }) => file === "static-checks.yml")!;
    expect(checks.code).toMatch(/^ {2}pull_request:\n/m);
    expect(checks.code).toMatch(/^ {2}push:\n {4}branches: \[main\]/m);
    const job = checks.code.split(/^ {2}whole-database:\n/m)[1]!;
    expect(job).toMatch(/run: bash scripts\/checks\.sh database\n/);
    expect(readFileSync("scripts/checks.sh", "utf8")).toContain(
      "check_database() { bash scripts/sql-tests/run-preview-replay.sh; }",
    );
    expect(job).toMatch(/PREVIEW_REPLAY_APT: \/\n/);
    // The server with the stand-ins, so nothing can be sent, and no secret.
    expect(job).not.toMatch(/secrets\.|supabase\.co/);
    const script = readFileSync(
      "scripts/sql-tests/run-preview-replay.sh",
      "utf8",
    );
    for (const rule of [
      "public.system_health_check()",
      "security-records.test.sql",
      "phr-record.test.sql",
      "check-types-match-live.mjs",
      'jobs ""',
    ])
      expect(script).toContain(rule);
    // The rules that hold for the whole schema alone.
    const records = readFileSync(
      "scripts/sql-tests/security-records.test.sql",
      "utf8",
    );
    for (const rule of [
      "no function is executable by everyone",
      "Crux Control''s figures still open",
      "every table a visitor holds a right on has row level security on",
    ])
      expect(records).toContain(rule);
  });

  it("builds main as well as each pull request", () => {
    const build = workflows.find(({ file }) => file === "build-check.yml")!;
    expect(build.code).toMatch(/^ {2}pull_request:/m);
    expect(build.code).toMatch(/^ {2}push:\n {4}branches: \[main\]/m);
  });
});
