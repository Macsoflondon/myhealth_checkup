import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

/**
 * scripts/check-secrets.sh runs before every build. Until 30/12/2026 it
 * skipped dot files (.env files, .github), missed the key types this project
 * holds, and printed "OK" when ripgrep was not installed. Each key below is
 * assembled here so that this file holds no key-shaped text itself.
 */
const SCRIPT = join(process.cwd(), "scripts/check-secrets.sh");
const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

const LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH";
const PLANTED: Record<string, string> = {
  ".env.production": `AWS=${"AKIA"}${"ABCDEFGHIJKLMNOP"}`,
  ".github/workflows/deploy.yml": `token: ${"gh"}p_${LETTERS.slice(0, 40)}`,
  ".lovable/notes.md": `${"sb_"}secret_${LETTERS.slice(0, 32)}`,
  "src/project-key.ts": `const k = "${"sk-"}proj-${LETTERS.slice(0, 32)}";`,
  "src/resend.ts": `const k = "${"re"}_${LETTERS.slice(0, 8)}_${LETTERS.slice(0, 24)}";`,
  "src/firecrawl.ts": `const k = "${"fc"}-${"0123456789abcdef".repeat(2)}";`,
  "src/apify.ts": `const k = "${"apify"}_api_${LETTERS.slice(0, 36)}";`,
  "src/service-account.json": `{"private_key": "${"-----BEGIN"} PRIVATE KEY-----\\n${LETTERS.repeat(2)}\\n"}`,
  "src/key.pem": `${"-----BEGIN"} RSA PRIVATE KEY-----\n${LETTERS}\n`,
};
const HARMLESS: Record<string, string> = {
  "src/fine.ts": `const a = "pre_release_${LETTERS.slice(0, 8)}_${LETTERS.slice(0, 24)}"; const r = /${"-----BEGIN"} PRIVATE KEY-----([\\s\\S]*?)-----END/;`,
  // Dependencies and the generated types file are not scanned.
  "node_modules/pkg/index.js": PLANTED[".env.production"]!,
  "src/integrations/supabase/types.ts": PLANTED[".env.production"]!,
};

function folder(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "secret-scan-"));
  made.push(dir);
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), `${text}\n`);
  }
  return dir;
}

/** A PATH that holds what the script needs and no ripgrep. */
function pathWithoutRipgrep(): string {
  const bin = mkdtempSync(join(tmpdir(), "secret-scan-bin-"));
  made.push(bin);
  for (const tool of ["bash", "grep", "sed", "head", "basename", "cat"]) {
    const found = (process.env["PATH"] ?? "")
      .split(delimiter)
      .map((dir) => join(dir, tool))
      .find((path) => existsSync(path));
    if (!found) throw new Error(`${tool} is not installed`);
    symlinkSync(found, join(bin, tool));
  }
  return bin;
}

function scan(dir: string, path = process.env["PATH"] ?? "") {
  const run = spawnSync("bash", [SCRIPT, dir], {
    encoding: "utf8",
    env: { ...process.env, PATH: path },
  });
  return { status: run.status, output: `${run.stdout}${run.stderr}` };
}

describe("the secret scan", () => {
  it("finds every planted key, in dot files too", () => {
    const { status, output } = scan(folder({ ...PLANTED, ...HARMLESS }));
    expect(status).toBe(1);
    for (const name of Object.keys(PLANTED)) expect(output).toContain(name);
    for (const name of Object.keys(HARMLESS))
      expect(output).not.toContain(name);
  });

  it("passes a folder with no key and says what it read", () => {
    const { status, output } = scan(folder(HARMLESS));
    expect(status).toBe(0);
    expect(output).toMatch(/OK: no secret patterns matched \(\d+ patterns/);
  });

  it("still reads the files when ripgrep is not installed", () => {
    const path = pathWithoutRipgrep();
    const dirty = scan(folder({ ...PLANTED, ...HARMLESS }), path);
    expect(dirty.status).toBe(1);
    for (const name of Object.keys(PLANTED))
      expect(dirty.output).toContain(name);
    expect(dirty.output).not.toContain("src/integrations/supabase/types.ts");
    const clean = scan(folder(HARMLESS), path);
    expect(clean.status).toBe(0);
    expect(clean.output).toContain("ripgrep is not installed");
  });

  it("names the file and line of a key, and never prints it", () => {
    for (const path of [process.env["PATH"] ?? "", pathWithoutRipgrep()]) {
      const { output } = scan(folder(PLANTED), path);
      expect(output).toContain("src/resend.ts:1");
      // Each planted key holds one of these.
      expect(output).not.toMatch(/abcdef|ABCDEF/);
    }
  });

  it("prints no key when the search broke off after it found one", () => {
    const bin = mkdtempSync(join(tmpdir(), "secret-scan-rg-"));
    made.push(bin);
    const key = PLANTED[".lovable/notes.md"]!;
    writeFileSync(
      join(bin, "rg"),
      `#!/bin/sh\necho 'src/a.ts:7:const k = "${key}"'\nexit 2\n`,
      { mode: 0o755 },
    );
    const { status, output } = scan(
      folder(HARMLESS),
      `${bin}${delimiter}${process.env["PATH"]}`,
    );
    expect(status).toBe(2);
    expect(output).toContain("src/a.ts:7");
    expect(output).not.toContain(key);
  });

  it("lets the publishable key pass, and nothing beside it or in its place", () => {
    const jwt = (role: string) =>
      [{ alg: "HS256" }, { iss: "supabase", role }, { made: "up, not signed" }]
        .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
        .join(".");
    const env = (key: string) => `VITE_SUPABASE_PUBLISHABLE_KEY="${key}"`;
    const anon = jwt("anon");
    expect(scan(folder({ ".env": env(anon), "src/a.ts": anon })).status).toBe(
      0,
    );
    const beside = scan(
      folder({
        ".env": env(anon),
        "src/a.ts": `["${anon}", "${PLANTED[".lovable/notes.md"]}"]`,
      }),
    );
    expect(beside.status).toBe(1);
    expect(beside.output).toContain("src/a.ts:1");
    for (const key of [jwt("service_role"), PLANTED[".lovable/notes.md"]!]) {
      const { status, output } = scan(folder({ ".env": env(key) }));
      expect(status).toBe(1);
      expect(output).toContain(".env:1");
    }
  });

  it("reads a folder whose .env names no key", () => {
    const { status, output } = scan(folder({ ".env": "OTHER=1" }));
    expect(output).toContain("OK: no secret patterns matched");
    expect(status).toBe(0);
  });

  it("fails when it cannot search at all", () => {
    const bin = mkdtempSync(join(tmpdir(), "secret-scan-empty-"));
    made.push(bin);
    const bash = (process.env["PATH"] ?? "")
      .split(delimiter)
      .map((dir) => join(dir, "bash"))
      .find((path) => existsSync(path))!;
    const run = spawnSync(bash, [SCRIPT, folder(HARMLESS)], {
      encoding: "utf8",
      env: { ...process.env, PATH: bin },
    });
    expect(run.status).not.toBe(0);
    expect(`${run.stdout}${run.stderr}`).not.toContain("OK: no secret");
  });
});
