import { assertEquals } from "jsr:@std/assert@1.0.19";
import { resolveEncryptionKey } from "./encryption-key.ts";

Deno.test("the environment key wins and Vault is not asked", async () => {
  let asked = 0;
  const resolved = await resolveEncryptionKey({
    env: (name) => (name === "ENCRYPTION_KEY" ? "env-key" : undefined),
    vault: () => {
      asked++;
      return Promise.resolve("vault-key");
    },
  });
  assertEquals(resolved, { key: "env-key", source: "environment" });
  assertEquals(asked, 0);
});

Deno.test("without an environment key the Vault key is used", async () => {
  const resolved = await resolveEncryptionKey({
    env: () => undefined,
    vault: () => Promise.resolve("vault-key"),
  });
  assertEquals(resolved, { key: "vault-key", source: "vault" });
});

Deno.test("a VITE_ prefixed name is never read", async () => {
  const names: string[] = [];
  await resolveEncryptionKey({
    env: (name) => {
      names.push(name);
      return undefined;
    },
    vault: () => Promise.resolve(null),
  });
  assertEquals(names, ["ENCRYPTION_KEY"]);
});

Deno.test(
  "no key anywhere, or a failing Vault call, resolves to null",
  async () => {
    assertEquals(
      await resolveEncryptionKey({
        env: () => undefined,
        vault: () => Promise.resolve(null),
      }),
      null,
    );
    assertEquals(
      await resolveEncryptionKey({
        env: () => undefined,
        vault: () => Promise.reject(new Error("refused")),
      }),
      null,
    );
  },
);
