import { strict as assert } from "node:assert";
import { isAdminOrigin, withAdminCors } from "./admin-cors.ts";

const ID = "37e227e1-0d67-4515-b064-99c243036534";

Deno.test("only the site and this project's previews are allowed", () => {
  for (const origin of [
    "https://myhealthcheckup.co.uk",
    "https://www.myhealthcheckup.co.uk",
    "https://myhealthcheckup.lovable.app",
    `https://id-preview--${ID}.lovable.app`,
    `https://${ID}.lovableproject.com`,
    `https://${ID}-dev.lovable.app`,
    "http://localhost:8080",
  ])
    assert.equal(isAdminOrigin(origin), true, origin);
  for (const origin of [
    null,
    "null",
    "https://evil.example",
    "http://myhealthcheckup.co.uk",
    "https://myhealthcheckup.co.uk.evil.example",
    "https://evil-myhealthcheckup.co.uk",
    "https://other.lovable.app",
    `https://${ID}.evil.example`,
    "https://localhost.evil.example:1",
  ])
    assert.equal(isAdminOrigin(origin), false, String(origin));
});

Deno.test("every answer names the caller's origin or none", async () => {
  const handler = withAdminCors(() =>
    Promise.resolve(
      new Response("{}", {
        status: 403,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": "*",
        },
      }),
    ),
  );
  const ask = (method: string, origin?: string) =>
    handler(
      new Request("https://functions.test/x", {
        method,
        headers: origin ? { origin } : {},
      }),
    );
  const ours = await ask("POST", "https://myhealthcheckup.co.uk");
  assert.equal(ours.status, 403);
  assert.equal(ours.headers.get("content-type"), "application/json");
  assert.equal(
    ours.headers.get("access-control-allow-origin"),
    "https://myhealthcheckup.co.uk",
  );
  assert.equal(ours.headers.get("vary"), "Origin");
  for (const other of [
    await ask("POST", "https://evil.example"),
    await ask("OPTIONS", "https://evil.example"),
    await ask("POST"),
  ])
    assert.equal(other.headers.get("access-control-allow-origin"), null);
  const preflight = await ask("OPTIONS", "https://myhealthcheckup.co.uk");
  assert.equal(preflight.status, 200);
  assert.match(
    preflight.headers.get("access-control-allow-headers") ?? "",
    /x-region/,
  );
});
