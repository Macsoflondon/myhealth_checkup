import { assertEquals } from "jsr:@std/assert@1.0.19";
import { outputAccessError, type StoredExportJob } from "./output-access.ts";

const completedJob: StoredExportJob = {
  user_id: "user-1",
  status: "completed",
  output: { bundle: { resourceType: "Bundle" } },
  expires_at: "2026-12-21T00:00:00.000Z",
};
const now = new Date("2026-12-14T00:00:00.000Z").getTime();

Deno.test(
  "withdrawn consent blocks a previously completed health export",
  async () => {
    const result = await outputAccessError(
      completedJob,
      "user-1",
      () => Promise.resolve(false),
      now,
    );

    assertEquals(result, { status: 403, error: "consent_required" });
  },
);

Deno.test(
  "active consent still permits an unexpired completed export",
  async () => {
    const result = await outputAccessError(
      completedJob,
      "user-1",
      () => Promise.resolve(true),
      now,
    );

    assertEquals(result, null);
  },
);

Deno.test(
  "another user's export is rejected before checking consent",
  async () => {
    let consentChecked = false;
    const result = await outputAccessError(
      completedJob,
      "user-2",
      () => {
        consentChecked = true;
        return Promise.resolve(true);
      },
      now,
    );

    assertEquals(result, { status: 403, error: "forbidden" });
    assertEquals(consentChecked, false);
  },
);
