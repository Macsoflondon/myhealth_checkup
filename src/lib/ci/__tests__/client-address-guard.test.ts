import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";

const allowed = new Set([
  "src/lib/mcp/rate-limit.ts",
  "src/lib/mcp/__tests__/client-ip.test.ts",
  "supabase/functions/_shared/client-ip.ts",
  "supabase/functions/_shared/client-ip.test.ts",
]);

function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === "node_modules" || entry.name === ".git") return [];
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? files(path)
      : /\.[cm]?[jt]sx?$/.test(path)
        ? [path]
        : [];
  });
}

function readsForwardedHeader(source: string): boolean {
  if (!source.toLowerCase().includes("x-forwarded-for")) return false;
  const ast = ts.createSourceFile(
    "file.tsx",
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const matches: ts.Node[] = [];
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node)) {
      const method = ts.isPropertyAccessExpression(node.expression)
        ? node.expression.name.text
        : ts.isElementAccessExpression(node.expression) &&
            ts.isStringLiteralLike(node.expression.argumentExpression)
          ? node.expression.argumentExpression.text
          : "";
      const header = node.arguments[0];
      if (
        ["get", "has"].includes(method) &&
        header &&
        ts.isStringLiteralLike(header) &&
        header.text.toLowerCase() === "x-forwarded-for"
      )
        matches.push(node);
    }
    if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteralLike(node.argumentExpression) &&
      node.argumentExpression.text.toLowerCase() === "x-forwarded-for"
    )
      matches.push(node);
    ts.forEachChild(node, visit);
  }
  visit(ast);
  return matches.length > 0;
}

it("guard recognises normal, mixed-case and bracket address reads", () => {
  expect(readsForwardedHeader('headers.get("x-forwarded-for")')).toBe(true);
  expect(readsForwardedHeader('headers["get"]("X-Forwarded-For")')).toBe(true);
  expect(readsForwardedHeader('headers["x-forwarded-for"]')).toBe(true);
  expect(
    readsForwardedHeader('new Headers({ "x-forwarded-for": "203.0.113.77" })'),
  ).toBe(false);
});

it("no site or Edge function reads X-Forwarded-For outside the approved helpers and tests", () => {
  const violations = [...files("src"), ...files("supabase/functions")]
    .filter(
      (path) =>
        !allowed.has(relative(process.cwd(), path).replaceAll("\\", "/")),
    )
    .filter((path) => readsForwardedHeader(readFileSync(path, "utf8")));
  expect(violations).toEqual([]);
});

/**
 * The other names an address travels under, and any of them kept in a
 * constant first. Only the shared helper may know them.
 */
const namesAddressHeader = (source: string): boolean =>
  /["'`](?:x-forwarded-for|x-real-ip|cf-connecting-ip|true-client-ip|forwarded)["'`]/i.test(
    source,
  );

it("no other file names a header that holds the caller's address", () => {
  expect(namesAddressHeader('const H = "X-Real-IP";')).toBe(true);
  const violations = [...files("src"), ...files("supabase/functions")]
    .map((path) => relative(process.cwd(), path).replaceAll("\\", "/"))
    .filter((path) => !/\.(test|spec)\.[cm]?[jt]sx?$|_test\.ts$/.test(path))
    // testing/ builds requests that carry one.
    .filter((path) => !/\/(?:_vendor|testing)\//.test(path))
    .filter((path) => !allowed.has(path))
    .filter((path) => namesAddressHeader(readFileSync(path, "utf8")));
  expect(violations).toEqual([]);
});

/**
 * A limit by address counts what one caller holds: an IPv4 address, or the
 * /64 of an IPv6 one. That rule lives in clientRateAddress (and ipRateKey,
 * which is built on it). A limiter that starts from clientIp keys on the
 * single address, and one home IPv6 connection then has 2^64 limits.
 *
 * So a file that reads the whole address either narrows it itself
 * (rateLimitAddress, or the affiliate helper visitorNetwork) or is one of
 * these, which keep it as a record, never as a limit key.
 */
const keepsTheAddressAsARecord = new Map([
  ["supabase/functions/_shared/client-ip.ts", "the helper itself"],
  [
    "supabase/functions/admin-recovery/index.ts",
    "admin_recovery_tokens.redeemed_ip",
  ],
  [
    "supabase/functions/newsletter-subscribe/index.ts",
    "newsletter_subscribers.consent_ip",
  ],
]);

const readsWholeAddress = (source: string): boolean =>
  /\b(?:clientIp|trustedClientIp)\s*\(/.test(source) &&
  !/\b(?:rateLimitAddress|visitorNetwork)\s*\(/.test(source);

it("guard recognises a read of the whole address", () => {
  expect(readsWholeAddress("const ip = clientIp(req.headers);")).toBe(true);
  expect(readsWholeAddress("trustedClientIp (headers) ?? null")).toBe(true);
  expect(readsWholeAddress("clientRateAddress(req.headers)")).toBe(false);
  expect(readsWholeAddress("export { clientIp, clientRateAddress };")).toBe(
    false,
  );
  // Read, then narrowed to what one caller holds before it is counted.
  expect(
    readsWholeAddress(
      'const ip = visitorNetwork(clientIp(request.headers) ?? "unknown");',
    ),
  ).toBe(false);
  expect(
    readsWholeAddress(
      "const ip = clientIp(headers);\nconst key = rateLimitAddress(ip ?? '');",
    ),
  ).toBe(false);
  // A helper that only shares the name's ending does not count as narrowing.
  expect(
    readsWholeAddress("myVisitorNetwork(1); const ip = clientIp(headers);"),
  ).toBe(true);
});

it("a limit by address starts from clientRateAddress, never from the whole address", () => {
  const violations = [...files("src"), ...files("supabase/functions")]
    .map((path) => relative(process.cwd(), path).replaceAll("\\", "/"))
    .filter((path) => !/\.(test|spec)\.[cm]?[jt]sx?$|_test\.ts$/.test(path))
    .filter((path) => !path.includes("/_vendor/"))
    .filter((path) => !keepsTheAddressAsARecord.has(path))
    .filter((path) => readsWholeAddress(readFileSync(path, "utf8")));
  expect(violations).toEqual([]);
});
