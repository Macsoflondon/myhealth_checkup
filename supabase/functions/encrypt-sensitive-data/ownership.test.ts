// Who may decrypt what. Needs no network: the key is a test value and the
// database is a fake.
import { assertEquals } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";
import { SENSITIVE_USER_PROFILE_FIELDS } from "../_shared/sensitive-profile-fields.ts";

Deno.env.set("ENCRYPTION_KEY", "a-key-used-only-by-this-test");
const handler = await captureHandler(() => import("./index.ts"));

interface Outcome {
  status: number;
  body: { success?: boolean; data?: unknown; error?: string };
  /** The select of each read of user_profiles. */
  profileSelects: string[];
  /** Every other table the function asked for. */
  otherTables: string[];
}

async function call(
  body: Record<string, unknown>,
  profile: () => Response,
): Promise<Outcome> {
  const profileSelects: string[] = [];
  const otherTables: string[] = [];
  let outcome: Pick<Outcome, "status" | "body"> | undefined;
  await withFakeSupabase(
    {},
    async () => {
      const response = await handler(
        new Request("https://test.local/encrypt-sensitive-data", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${userToken("aal1")}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
        }),
      );
      outcome = { status: response.status, body: await response.json() };
    },
    {},
    (url) => {
      if (!url.pathname.startsWith("/rest/v1/")) return null;
      const table = url.pathname.slice("/rest/v1/".length);
      if (table === "user_profiles") {
        profileSelects.push(url.searchParams.get("select") ?? "");
        return profile();
      }
      if (table !== "edge_function_logs") otherTables.push(table);
      return null;
    },
  );
  return { ...outcome!, profileSelects, otherTables };
}

const noProfile = () => Response.json([]);

async function encrypted(plain: string): Promise<string> {
  const { status, body } = await call(
    { action: "encrypt", data: plain },
    noProfile,
  );
  assertEquals(status, 200);
  const value = body.data;
  if (typeof value !== "string" || !value.startsWith("enc:"))
    throw new Error("encrypt did not return a ciphertext");
  return value;
}

Deno.test(
  "a person reads back the values their own profile holds",
  async () => {
    const phone = await encrypted("07700 900123");
    const birth = await encrypted("1980-02-03");
    const { status, body, profileSelects, otherTables } = await call(
      {
        action: "decryptFields",
        data: { phone_number: phone, date_of_birth: birth, city: "Leeds" },
      },
      () => Response.json([{ phone_number: phone, date_of_birth: birth }]),
    );
    assertEquals(status, 200);
    assertEquals(body.data, {
      phone_number: "07700 900123",
      date_of_birth: "1980-02-03",
      city: "Leeds",
    });
    // The ownership read names the seven columns that exist, and no other
    // table is read.
    assertEquals(profileSelects, [SENSITIVE_USER_PROFILE_FIELDS.join(",")]);
    assertEquals(otherTables, []);
  },
);

Deno.test(
  "a value the caller's profile does not hold is never decrypted",
  async () => {
    const someoneElses = await encrypted("07700 900999");
    const fields = await call(
      { action: "decryptFields", data: { phone_number: someoneElses } },
      () => Response.json([{ phone_number: null }]),
    );
    assertEquals(fields.status, 200);
    assertEquals(fields.body.data, { phone_number: null });

    const single = await call({ action: "decrypt", data: someoneElses }, () =>
      Response.json([{ phone_number: null }]),
    );
    assertEquals(single.status, 403);
    assertEquals(single.body.data, undefined);
  },
);

Deno.test(
  "a failed ownership read is an error, not an empty profile",
  async () => {
    const phone = await encrypted("07700 900123");
    const failed = () =>
      Response.json(
        {
          code: "42703",
          message: "column user_profiles.nhs_number does not exist",
        },
        { status: 400 },
      );
    for (const body of [
      { action: "decryptFields", data: { phone_number: phone } },
      { action: "decrypt", data: phone },
    ]) {
      const { status, body: answer } = await call(body, failed);
      assertEquals(status, 500);
      assertEquals(answer.success, undefined);
      assertEquals(answer.data, undefined);
    }
  },
);

Deno.test("encrypting needs no ownership read", async () => {
  const { status, profileSelects } = await call(
    { action: "encryptFields", data: { phone_number: "07700 900123" } },
    noProfile,
  );
  assertEquals(status, 200);
  assertEquals(profileSelects, []);
});

Deno.test("nobody is served without a signed-in account", async () => {
  for (const headers of [{}, { Authorization: "Bearer not-a-token" }] as Record<
    string,
    string
  >[]) {
    let reads = 0;
    await withFakeSupabase(
      {},
      async () => {
        for (const action of ["encrypt", "decrypt"]) {
          const response = await handler(
            new Request("https://test.local/encrypt-sensitive-data", {
              method: "POST",
              headers,
              body: JSON.stringify({ action, data: "07700 900123" }),
            }),
          );
          assertEquals(response.status, 401);
          assertEquals((await response.json()).data, undefined);
        }
      },
      {},
      (url) => {
        if (url.pathname.startsWith("/auth/v1/user"))
          return Response.json({ msg: "invalid JWT" }, { status: 401 });
        if (url.pathname.endsWith("/user_profiles")) reads++;
        return null;
      },
    );
    assertEquals(reads, 0);
  }
});
