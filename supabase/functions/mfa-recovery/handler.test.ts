import { strict as assert } from "node:assert";
import {
  LEGACY_SHA256,
  PBKDF2,
  pbkdf2Hex,
  type NewCodeHash,
  type StoredCode,
} from "./codes.ts";
import {
  ATTEMPT_LIMIT,
  ATTEMPT_WINDOW_SECONDS,
  createHandler,
  ISSUE_LIMIT_KEY,
  REDEEM_LIMIT_KEY,
  type Caller,
  type RecoveryLogEntry,
} from "./handler.ts";

const USER = "00000000-0000-4000-8000-0000000000a1";
const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const sha256Hex = async (text: string) =>
  hex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
    ),
  );

/** One account's codes, authenticators, attempt counts and log, in memory. */
function account(options: { caller?: Caller | null } = {}) {
  const state = {
    codes: [] as StoredCode[],
    authenticators: 1,
    hits: new Map<string, number>(),
    limitCalls: [] as [string, string, number, number][],
    log: [] as RecoveryLogEntry[],
    limitFails: false,
    /** What a read returns when it ran before another request's write. */
    staleRead: null as StoredCode[] | null,
    readFails: false,
    removalFails: false,
    storeFails: false,
    stored: [] as NewCodeHash[][],
  };
  const caller =
    options.caller === undefined ? { id: USER, aal: "aal2" } : options.caller;
  const handler = createHandler({
    caller: () => Promise.resolve(caller),
    withinLimit: (key, userId, limit, windowSeconds) => {
      state.limitCalls.push([key, userId, limit, windowSeconds]);
      if (state.limitFails) return Promise.reject(new Error("no counter"));
      const hits = (state.hits.get(key) ?? 0) + 1;
      state.hits.set(key, hits);
      return Promise.resolve(hits <= limit);
    },
    codes: () =>
      state.readFails
        ? Promise.reject(new Error("unreadable"))
        : Promise.resolve(
            (state.staleRead ?? state.codes).map((code) => ({ ...code })),
          ),
    markUsed: (id) => {
      const code = state.codes.find((row) => row.id === id);
      if (!code || code.used_at) return Promise.resolve(false);
      code.used_at = "2026-12-31T10:00:00Z";
      return Promise.resolve(true);
    },
    removeAuthenticators: () => {
      if (state.removalFails) return Promise.resolve(false);
      state.authenticators = 0;
      return Promise.resolve(true);
    },
    hasAuthenticator: () => Promise.resolve(state.authenticators > 0),
    discardUnused: () => {
      state.codes = state.codes.filter((code) => code.used_at);
      return Promise.resolve();
    },
    discardAll: () => {
      state.codes = [];
      return Promise.resolve();
    },
    store: (_userId, codes) => {
      if (state.storeFails) return Promise.resolve(false);
      state.stored.push(codes);
      state.codes = codes.map((code, index) => ({
        id: `issued-${index}`,
        code_hash: code.hash,
        hash_algorithm: PBKDF2,
        hash_iterations: code.iterations,
        hash_salt: code.salt,
        used_at: null,
      }));
      return Promise.resolve(true);
    },
    log: (entry) => {
      state.log.push(entry);
      return Promise.resolve();
    },
  });
  const send = async (body: unknown, method = "POST") => {
    const response = await handler(
      new Request("https://example.test/mfa-recovery", {
        method,
        body: method === "POST" ? JSON.stringify(body) : undefined,
      }),
    );
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      body: (text ? JSON.parse(text) : null) as Record<string, unknown> | null,
    };
  };
  return { state, send };
}

/** A code in today's format. Few iterations here: the default is tested apart. */
async function newCode(id: string, code: string): Promise<StoredCode> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return {
    id,
    code_hash: await pbkdf2Hex(code, salt, 1000),
    hash_algorithm: PBKDF2,
    hash_iterations: 1000,
    hash_salt: hex(salt),
    used_at: null,
  };
}
/** A code as it was stored before 31/12/2026. */
async function oldCode(id: string, code: string): Promise<StoredCode> {
  return {
    id,
    code_hash: await sha256Hex(code),
    hash_algorithm: LEGACY_SHA256,
    hash_iterations: null,
    hash_salt: null,
    used_at: null,
  };
}
const lastLog = (state: { log: RecoveryLogEntry[] }) =>
  state.log[state.log.length - 1];

Deno.test(
  "a new-format code resets two-step sign-in and stays as a used code",
  async () => {
    const { state, send } = account();
    state.codes = [
      await newCode("one", "AAAAAAAAAA"),
      await newCode("two", "BBBBBBBBBB"),
    ];
    const answer = await send({ code: "aaaaa-aaaaa" });
    assert.equal(answer.status, 200);
    assert.equal(answer.body?.ok, true);
    assert.equal(state.authenticators, 0);
    // The used code is the record. The other belonged to the removed authenticator.
    assert.deepEqual(
      state.codes.map((code) => [code.id, code.used_at !== null]),
      [["one", true]],
    );
    assert.deepEqual(lastLog(state), {
      userId: USER,
      status: "allowed",
      action: "redeem",
    });
  },
);

Deno.test("an old-format code still redeems", async () => {
  const { state, send } = account();
  state.codes = [
    await oldCode("old", "CCCCCCCCCC"),
    await newCode("new", "AAAAAAAAAA"),
  ];
  const answer = await send({ code: "CCCCC-CCCCC" });
  assert.equal(answer.status, 200);
  assert.equal(state.authenticators, 0);
  assert.equal(
    state.codes.find((code) => code.id === "old")?.used_at !== null,
    true,
  );
});

Deno.test(
  "a wrong code is refused, changes nothing and is logged",
  async () => {
    const { state, send } = account();
    state.codes = [await newCode("one", "AAAAAAAAAA")];
    for (const code of [
      "ZZZZZ-ZZZZZ",
      "AAAAA-AAAA",
      "",
      null,
      12345,
      "AAAAA—AAAAA",
      "A".repeat(5000),
    ]) {
      const answer = await send({ code });
      assert.equal(answer.status, 400);
      assert.deepEqual(answer.body, {
        ok: false,
        reason: "wrong_code",
        message: "We do not recognise that code.",
      });
      if (state.log.length === ATTEMPT_LIMIT) break;
    }
    assert.equal(state.authenticators, 1);
    assert.equal(state.codes[0].used_at, null);
    assert.ok(state.log.length > 0);
    for (const entry of state.log)
      assert.deepEqual(entry, {
        userId: USER,
        status: "denied",
        action: "redeem",
        reason: "wrong_code",
      });
    // Nothing typed is kept in the log.
    assert.ok(!JSON.stringify(state.log).includes("ZZZZZ"));
  },
);

Deno.test("a right code used twice is refused the second time", async () => {
  const { state, send } = account();
  state.codes = [await newCode("one", "AAAAAAAAAA")];
  assert.equal((await send({ code: "AAAAA-AAAAA" })).status, 200);
  state.authenticators = 1; // a new authenticator was set up afterwards
  const again = await send({ code: "AAAAA-AAAAA" });
  assert.equal(again.status, 400);
  assert.equal(again.body?.reason, "already_used");
  assert.equal(again.body?.message, "You have already used that backup code.");
  assert.equal(state.authenticators, 1);
  assert.equal(lastLog(state).reason, "already_used");
});

Deno.test("two requests with the same code cannot both use it", async () => {
  const { state, send } = account();
  state.codes = [await newCode("one", "AAAAAAAAAA")];
  // The second request read the code as unused before the first marked it.
  state.staleRead = state.codes.map((code) => ({ ...code }));
  state.codes[0].used_at = "2026-12-31T10:00:00Z";
  const late = await send({ code: "AAAAA-AAAAA" });
  assert.equal(late.status, 400);
  assert.equal(late.body?.reason, "already_used");
  assert.equal(state.authenticators, 1);
});

Deno.test(
  "the sixth attempt in fifteen minutes is refused, right code or not",
  async () => {
    const { state, send } = account();
    state.codes = [await newCode("one", "AAAAAAAAAA")];
    for (let attempt = 1; attempt <= ATTEMPT_LIMIT; attempt++)
      assert.equal((await send({ code: "ZZZZZ-ZZZZZ" })).status, 400);
    const sixth = await send({ code: "AAAAA-AAAAA" });
    assert.equal(sixth.status, 429);
    assert.deepEqual(sixth.body, {
      ok: false,
      reason: "rate_limited",
      message: "Too many attempts. Wait 15 minutes, then try again.",
    });
    assert.equal(state.authenticators, 1);
    assert.equal(state.codes[0].used_at, null);
    assert.deepEqual(lastLog(state), {
      userId: USER,
      status: "denied",
      action: "redeem",
      reason: "rate_limited",
    });
    // Counted for the account, five in fifteen minutes.
    assert.equal(ATTEMPT_LIMIT, 5);
    assert.equal(ATTEMPT_WINDOW_SECONDS, 900);
    assert.deepEqual(state.limitCalls[0], [REDEEM_LIMIT_KEY, USER, 5, 900]);
  },
);

Deno.test(
  "no attempt is made when the attempts cannot be counted",
  async () => {
    const { state, send } = account();
    state.codes = [await newCode("one", "AAAAAAAAAA")];
    state.limitFails = true;
    const answer = await send({ code: "AAAAA-AAAAA" });
    assert.equal(answer.status, 503);
    assert.equal(state.authenticators, 1);
    assert.equal(state.codes[0].used_at, null);
    assert.equal(lastLog(state).status, "error");
  },
);

Deno.test("a code is kept unused when the codes cannot be read", async () => {
  const { state, send } = account();
  state.codes = [await newCode("one", "AAAAAAAAAA")];
  state.readFails = true;
  const answer = await send({ code: "AAAAA-AAAAA" });
  assert.equal(answer.status, 500);
  assert.equal(state.authenticators, 1);
  assert.equal(state.codes[0].used_at, null);
});

Deno.test("a failed reset says so", async () => {
  const { state, send } = account();
  state.codes = [await newCode("one", "AAAAAAAAAA")];
  state.removalFails = true;
  const answer = await send({ code: "AAAAA-AAAAA" });
  assert.equal(answer.status, 500);
  assert.equal(answer.body?.ok, false);
  assert.deepEqual(lastLog(state), {
    userId: USER,
    status: "error",
    action: "redeem",
    reason: "authenticator_not_removed",
  });
});

Deno.test(
  "nobody signed in gets nothing, and no attempt is counted",
  async () => {
    const { state, send } = account({ caller: null });
    for (const body of [
      { code: "AAAAA-AAAAA" },
      { action: "issue" },
      { action: "discard" },
    ])
      assert.equal((await send(body)).status, 401);
    assert.equal(state.limitCalls.length, 0);
    assert.equal(state.log.length, 0);
  },
);

Deno.test("a body that is not a request is refused", async () => {
  const { send, state } = account();
  for (const body of ["text", null, [], 7])
    assert.equal((await send(body)).status, 400);
  assert.equal((await send({ action: "erase" })).status, 400);
  assert.equal((await send({}, "GET")).status, 405);
  assert.equal(state.authenticators, 1);
});

Deno.test("new codes are salted slow hashes, shown once", async () => {
  const { state, send } = account();
  state.codes = [await oldCode("old", "CCCCCCCCCC")];
  const answer = await send({ action: "issue" });
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get("Cache-Control"), "no-store");
  const codes = answer.body?.codes as string[];
  assert.equal(codes.length, 10);
  assert.equal(new Set(codes).size, 10);
  for (const code of codes)
    assert.match(code, /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/);

  const stored = state.stored[0];
  assert.equal(stored.length, 10);
  assert.equal(new Set(stored.map((code) => code.salt)).size, 10);
  for (const code of stored) {
    assert.ok(code.iterations >= 210_000);
    assert.match(code.salt, /^[0-9a-f]{32}$/);
    assert.match(code.hash, /^[0-9a-f]{64}$/);
  }
  // Nothing that is stored or logged holds a code.
  const kept = JSON.stringify([state.stored, state.log]);
  for (const code of codes) assert.ok(!kept.includes(code.replace("-", "")));
  // The old-format code is gone, and a new one redeems.
  assert.ok(state.codes.every((code) => code.hash_algorithm === PBKDF2));
  assert.equal((await send({ code: codes[3] })).status, 200);
  assert.deepEqual(state.limitCalls[0], [ISSUE_LIMIT_KEY, USER, 5, 900]);
});

Deno.test("new codes need a session that passed two-step sign-in", async () => {
  for (const aal of ["aal1", null]) {
    const { state, send } = account({ caller: { id: USER, aal } });
    const answer = await send({ action: "issue" });
    assert.equal(answer.status, 403);
    assert.equal(answer.body?.reason, "two_step_required");
    assert.equal(state.stored.length, 0);
    assert.equal(lastLog(state).status, "denied");
  }
});

Deno.test("new codes that could not be stored are not shown", async () => {
  const { state, send } = account();
  state.storeFails = true;
  const answer = await send({ action: "issue" });
  assert.equal(answer.status, 500);
  assert.equal(answer.body?.codes, undefined);
  assert.equal(lastLog(state).reason, "codes_not_stored");
});

Deno.test(
  "codes are removed only once the account has no authenticator",
  async () => {
    const { state, send } = account({ caller: { id: USER, aal: "aal1" } });
    state.codes = [await newCode("one", "AAAAAAAAAA")];
    const kept = await send({ action: "discard" });
    assert.equal(kept.status, 409);
    assert.equal(state.codes.length, 1);
    state.authenticators = 0;
    const removed = await send({ action: "discard" });
    assert.equal(removed.status, 200);
    assert.equal(state.codes.length, 0);
  },
);
