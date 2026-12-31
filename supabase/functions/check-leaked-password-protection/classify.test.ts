import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { classifyProbe } from "./classify.ts";

Deno.test("enabled when weak_password reasons include pwned", () => {
  const result = classifyProbe({
    error: {
      name: "AuthWeakPasswordError",
      code: "weak_password",
      message: "Password is known to be weak and easy to guess",
      reasons: ["pwned"],
    },
    userId: null,
  });
  assertEquals(result.status, "enabled");
});

Deno.test("enabled when pwned is one of several reasons", () => {
  assertEquals(
    classifyProbe({
      error: { code: "weak_password", reasons: ["length", "pwned"] },
      userId: null,
    }).status,
    "enabled",
  );
});

Deno.test("recognises the error class name without a code", () => {
  assertEquals(
    classifyProbe({
      error: { name: "AuthWeakPasswordError", reasons: ["pwned"] },
      userId: null,
    }).status,
    "enabled",
  );
});

Deno.test("unknown, with reasons listed, when another rule failed", () => {
  const result = classifyProbe({
    error: { code: "weak_password", reasons: ["length", "characters"] },
    userId: null,
  });
  assertEquals(result.status, "unknown");
  assertEquals(result.detail.includes("length, characters"), true);
});

Deno.test("unknown when weak_password carries no reasons", () => {
  const result = classifyProbe({
    error: { code: "weak_password", message: "weak" },
    userId: null,
  });
  assertEquals(result.status, "unknown");
  assertEquals(result.detail.includes("no reasons given"), true);
});

Deno.test("a message that only mentions weakness is not enough", () => {
  assertEquals(
    classifyProbe({
      error: {
        code: "validation_failed",
        message: "Password is known to be weak (pwned)",
      },
      userId: null,
    }).status,
    "unknown",
  );
});

Deno.test(
  "unknown with the code, never the message, for any other error",
  () => {
    const result = classifyProbe({
      error: {
        code: "signup_disabled",
        message: "Signups not allowed for this instance",
      },
      userId: null,
    });
    assertEquals(result.status, "unknown");
    assertEquals(
      result.detail,
      "We cannot tell. The sign-in server refused the test account (signup_disabled).",
    );
    assertEquals(
      classifyProbe({
        error: {
          name: "AuthRetryableFetchError",
          message: "secret.host failed",
        },
        userId: null,
      }).detail,
      "We cannot tell. The sign-in server did not answer the test. Try again.",
    );
  },
);

Deno.test("disabled when no error and a user was created", () => {
  assertEquals(
    classifyProbe({ error: null, userId: "u-1" }).status,
    "disabled",
  );
});

Deno.test("unknown when neither an error nor a user is returned", () => {
  assertEquals(classifyProbe({ error: null, userId: null }).status, "unknown");
});
