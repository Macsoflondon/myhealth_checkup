// No record, no data: health data leaves only after the read is in audit_logs.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  SERVICE_KEY,
  USER_ID,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";
import { signExportOutput } from "./output-proof.ts";
import { createShareToken } from "./share-token.ts";

const handler = await captureHandler(() => import("./index.ts"));
const GRANT = "44444444-4444-4444-8444-444444444444";
const JOB = "55555555-5555-4555-8555-555555555555";
/** The readings cannot be read. */
let resultsDown = false;
/** The finished export cannot be stored. */
let storeDown = false;
const RESULT = {
  id: "66666666-6666-4666-8666-666666666666",
  biomarker_name: "Ferritin-marker",
  value: 41,
  unit: "ug/L",
  reference_range_min: null,
  reference_range_max: null,
  status: null,
  uploaded_test_result_id: null,
  recorded_at: "2026-12-01T09:00:00Z",
};

/** A token whose claims the client can read by itself. */
const part = (value: unknown) =>
  btoa(JSON.stringify(value))
    .replace(/=+$/, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
const TOKEN = `${part({ alg: "HS256", typ: "JWT" })}.${part({
  sub: USER_ID,
  role: "authenticated",
  aal: "aal2",
  exp: Math.floor(Date.now() / 1000) + 3600,
})}.${btoa("signature").replace(/=+$/, "")}`;

/** A finished export, signed as the export job signs it. */
async function finishedJob() {
  const expires_at = new Date(Date.now() + 86_400_000).toISOString();
  const output = {
    bundle: { resourceType: "Bundle", entry: [{ id: "Ferritin-marker" }] },
  };
  const proof = await signExportOutput(
    JOB,
    USER_ID,
    expires_at,
    output,
    SERVICE_KEY,
  );
  return {
    user_id: USER_ID,
    status: "completed",
    expires_at,
    output: { ...output, proof },
  };
}

async function call(
  path: string,
  recorded: "yes" | "refused" | "no answer",
  init: RequestInit = { headers: { Authorization: `Bearer ${TOKEN}` } },
) {
  const jobs: Array<Record<string, unknown>> = [];
  const order: string[] = [];
  const records: Array<Record<string, unknown>> = [];
  let result: { status: number; text: string } | undefined;
  await withFakeSupabase({}, async () => {
    const inner = globalThis.fetch;
    globalThis.fetch = async (input, options) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const name = url.pathname.split("/").at(-1) ?? "";
      const method = options?.method ?? "GET";
      const body =
        typeof options?.body === "string" ? JSON.parse(options.body) : null;
      if (name === "log_data_access_with_reason") {
        order.push("recorded");
        records.push(body);
        if (recorded === "no answer") throw new TypeError("connection reset");
        return recorded === "yes"
          ? Response.json(null)
          : Response.json(
              { message: "permission denied", code: "42501" },
              { status: 403 },
            );
      }
      if (name === "user" && url.pathname.includes("/auth/"))
        return Response.json({ id: USER_ID, aud: "authenticated" });
      if (name === "clinical_consent_records")
        return Response.json([{ id: "c1", expires_at: null }]);
      if (name === "biomarker_readings" && resultsDown)
        return Response.json(
          { message: "relation secret_table is broken" },
          { status: 500 },
        );
      if (name === "biomarker_readings") return Response.json([RESULT]);
      if (name === "uploaded_test_results") return Response.json([]);
      if (name === "data_sharing_grants" && method === "GET")
        return Response.json([
          {
            id: GRANT,
            user_id: USER_ID,
            status: "active",
            expires_at: new Date(Date.now() + 86_400_000).toISOString(),
            scope: {},
            access_count: 0,
          },
        ]);
      if (name === "data_sharing_grants") {
        order.push("counted");
        return new Response(null, { status: 204 });
      }
      if (name === "fhir_export_jobs" && method === "GET")
        return Response.json([await finishedJob()]);
      if (name === "fhir_export_jobs" && method === "POST")
        return Response.json({ id: JOB }, { status: 201 });
      if (name === "fhir_export_jobs" && method === "PATCH") {
        jobs.push(body);
        order.push(String(body.status));
        if (storeDown && body.status === "completed")
          return Response.json(
            { message: "value too long for secret_table" },
            { status: 500 },
          );
        return new Response(null, { status: 204 });
      }
      return await inner(input, options);
    };
    try {
      const response = await handler(
        new Request(`https://test.local/functions/v1/fhir-export${path}`, init),
      );
      result = { status: response.status, text: await response.text() };
      // The export job runs on after the answer.
      await new Promise((resolve) => setTimeout(resolve, 50));
    } finally {
      globalThis.fetch = inner;
    }
  });
  return { ...result!, jobs, order, records };
}

Deno.test("a download is refused when the read was not recorded", async () => {
  const good = await call("/", "yes");
  assertEquals(
    [good.status, good.text.includes("Ferritin-marker")],
    [200, true],
  );
  for (const recorded of ["refused", "no answer"] as const) {
    const refused = await call("/", recorded);
    assertEquals(
      [refused.status, JSON.parse(refused.text).error],
      [503, "read_not_recorded"],
      recorded,
    );
    assertEquals(refused.text.includes("Ferritin-marker"), false);
  }
});

Deno.test(
  "so is a recipient's link, which is not counted as opened",
  async () => {
    const token = await createShareToken(
      USER_ID,
      Date.now() + 86_400_000,
      SERVICE_KEY,
    );
    const good = await call(`/shared/${token}`, "yes", {});
    assertEquals([good.status, good.order], [200, ["recorded", "counted"]]);
    const refused = await call(`/shared/${token}`, "refused", {});
    assertEquals([refused.status, refused.order], [503, ["recorded"]]);
    assertEquals(refused.text.includes("Ferritin-marker"), false);
  },
);

Deno.test(
  "an export job stores nothing to download without the record",
  async () => {
    const init = {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}` },
      body: "{}",
    };
    const good = await call("/$export", "yes", init);
    assertEquals(good.order, ["in-progress", "recorded", "completed"]);
    const refused = await call("/$export", "refused", init);
    assertEquals(refused.order, ["in-progress", "recorded", "error"]);
    assertEquals(refused.jobs.at(-1)?.["error_message"], "read_not_recorded");
    assertEquals(
      refused.jobs.some((job) => "output" in job),
      false,
    );
  },
);

Deno.test("each download of a finished export is recorded first", async () => {
  const path = `/output/${JOB}`;
  for (let i = 0; i < 2; i++) {
    const good = await call(path, "yes");
    assertEquals(
      [good.status, good.text.includes("Ferritin-marker")],
      [200, true],
    );
    assertEquals(
      good.records.map((r) => [r._table_name, r._record_id, r._reason_code]),
      [["fhir_export_jobs", JOB, "FHIR_ASYNC_DOWNLOAD"]],
    );
  }
  for (const recorded of ["refused", "no answer"] as const) {
    const refused = await call(path, recorded);
    assertEquals(
      [refused.status, JSON.parse(refused.text).error, refused.order],
      [503, "read_not_recorded", ["recorded"]],
      recorded,
    );
    assertEquals(refused.text.includes("Ferritin-marker"), false);
  }
});

Deno.test("a database fault is answered with a code of ours", async () => {
  resultsDown = true;
  try {
    const download = await call("/", "yes");
    assertEquals(
      [download.status, JSON.parse(download.text)],
      [500, { error: "export_failed" }],
    );
    const job = await call("/$export", "yes", {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}` },
      body: "{}",
    });
    assertEquals(job.jobs.at(-1)?.["error_message"], "export_failed");
  } finally {
    resultsDown = false;
  }
});

Deno.test(
  "an export that could not be stored ends as an error, never in progress",
  async () => {
    storeDown = true;
    try {
      const job = await call("/$export", "yes", {
        method: "POST",
        headers: { Authorization: `Bearer ${TOKEN}` },
        body: "{}",
      });
      assertEquals(job.order, [
        "in-progress",
        "recorded",
        "completed",
        "error",
      ]);
      assertEquals(job.jobs.at(-1)?.["error_message"], "export_failed");
    } finally {
      storeDown = false;
    }
  },
);

Deno.test(
  "the platform is asked to keep running until the export is finished",
  async () => {
    const kept: Promise<unknown>[] = [];
    const runtime = globalThis as unknown as Record<string, unknown>;
    runtime["EdgeRuntime"] = {
      waitUntil: (work: Promise<unknown>) => void kept.push(work),
    };
    try {
      await call("/$export", "yes", {
        method: "POST",
        headers: { Authorization: `Bearer ${TOKEN}` },
        body: "{}",
      });
      // The export, and perhaps the call log's own row.
      assertEquals(kept.length >= 1, true);
      const withoutExport = kept.length;
      await call("/", "yes");
      assertEquals(kept.length - withoutExport, withoutExport - 1);
    } finally {
      delete runtime["EdgeRuntime"];
    }
  },
);
