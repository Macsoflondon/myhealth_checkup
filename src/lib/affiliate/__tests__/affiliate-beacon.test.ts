import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { queryStub } from "@/test/query-stub";
import {
  admitClick,
  handleAffiliateBeacon,
  handleAffiliateRedirectWith,
  lookupTest,
  type AffiliateBeaconDeps,
  type AffiliateClickRow,
  type ClickDecision,
} from "@/routes/api/public/affiliate-click";

const TEST_ID = "dcc3f301-4eca-4b0c-bf67-33fa13c8854a";
function run(body: Record<string, unknown>) {
  const rows: AffiliateClickRow[] = [];
  const req = new Request("http://x/api/public/affiliate-click", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return handleAffiliateBeacon(req, {
    lookupTest: async (id) =>
      id === TEST_ID
        ? {
            id,
            provider_id: "medichecks",
            url: "https://www.medichecks.com/products/x",
          }
        : null,
    admit: async () => "ok",
    insert: async (r) => (rows.push(r), true),
  }).then((res) => ({ status: res.status, rows }));
}
const base = {
  click_id: "8b0e0e5e-1111-4222-8333-444455556666",
  provider_id: "medichecks",
  source_page: "/compare",
  placement: "card",
  destination_host: "evil.example",
};

describe("booking click beacon", () => {
  it("stores the catalogue URL's host, not a forged destination_host", async () => {
    const { status, rows } = await run({ ...base, test_id: TEST_ID });
    expect(status).toBe(204);
    expect(rows[0].destination_host).toBe("www.medichecks.com");
  });
  it("stores the provider's configured host when no test is given", async () => {
    const { rows } = await run({ ...base, test_id: null });
    expect(rows[0].destination_host).toBe("medichecks.com");
    expect(JSON.stringify(rows)).not.toContain("evil.example");
  });
  it("still accepts clients that send no destination_host", async () => {
    const { destination_host: _d, ...rest } = base;
    expect((await run({ ...rest, test_id: null })).status).toBe(204);
  });
});

const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";

function harness(decision: ClickDecision, page = "/compare") {
  const rows: AffiliateClickRow[] = [];
  const deps: AffiliateBeaconDeps = {
    lookupTest: async (id) => ({
      id,
      provider_id: "medichecks",
      url: "https://www.medichecks.com/products/x",
    }),
    admit: async () => decision,
    insert: async (r) => (rows.push(r), true),
  };
  const get = () =>
    handleAffiliateRedirectWith(
      new Request(
        `http://x/api/public/affiliate-click?test=${TEST_ID}&pl=card&src=${page}`,
        { headers: { "user-agent": IPHONE } },
      ),
      deps,
    );
  const post = () =>
    handleAffiliateBeacon(
      new Request("http://x/api/public/affiliate-click", {
        method: "POST",
        headers: { "user-agent": IPHONE, origin: "http://x" },
        body: JSON.stringify({ ...base, source_page: page, test_id: null }),
      }),
      deps,
    );
  return { rows, get, post };
}

describe("a test that is delisted or cannot be read", () => {
  const world = (lookupTest: AffiliateBeaconDeps["lookupTest"]) => {
    const rows: AffiliateClickRow[] = [];
    const deps: AffiliateBeaconDeps = {
      lookupTest,
      admit: async () => "ok",
      insert: async (row) => (rows.push(row), true),
    };
    const url = "http://x/api/public/affiliate-click";
    return {
      rows,
      get: () =>
        handleAffiliateRedirectWith(
          new Request(`${url}?test=${TEST_ID}`),
          deps,
        ),
      post: () =>
        handleAffiliateBeacon(
          new Request(url, {
            method: "POST",
            body: JSON.stringify({ ...base, test_id: TEST_ID }),
          }),
          deps,
        ),
    };
  };

  it("counts a booking from a page opened before the test was delisted, and redirects nobody to it", async () => {
    const w = world(async (id) => ({
      id,
      provider_id: base.provider_id,
      url: "https://www.medichecks.com/products/x",
      is_active: false,
    }));
    expect((await w.post()).status).toBe(204);
    expect(w.rows[0]?.test_id).toBe(TEST_ID);
    const answer = await w.get();
    expect(answer.status).toBe(404);
    expect(await answer.text()).toMatch(/no longer listed/);
  });

  it("counts no click for a provider that does not sell the test", async () => {
    const w = world(async (id) => ({
      id,
      provider_id: "randox",
      // Its address alone would not give it away.
      url: "https://www.medichecks.com/products/x",
    }));
    expect((await w.post()).status).toBe(400);
    expect(w.rows).toEqual([]);
  });

  it("passes on that the database did not answer, and an unknown test as none", async () => {
    const answers = { data: null, error: null as { message: string } | null };
    const admin = queryStub(() => answers) as unknown as Parameters<
      typeof lookupTest
    >[0];
    await expect(lookupTest(admin, TEST_ID)).resolves.toBeNull();
    answers.error = { message: "canceling statement" };
    await expect(lookupTest(admin, TEST_ID)).rejects.toThrow(
      "the test could not be read",
    );
  });

  it("does not call a test unknown when the read failed", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const w = world(() => Promise.reject(new Error("down")));
    const answer = await w.get();
    expect(answer.status).toBe(503);
    expect(await answer.text()).toMatch(/try again/);
    expect((await w.post()).status).toBe(503);
    quiet.mockRestore();
  });
});

describe("click limits", () => {
  beforeEach(() => vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-secret"));
  afterEach(() => vi.unstubAllEnvs());

  it("records a click past the address limit as burst", async () => {
    const h = harness("burst");
    expect((await h.get()).status).toBe(302);
    expect((await h.post()).status).toBe(204);
    expect(h.rows.map((r) => r.traffic_flag)).toEqual(["burst", "burst"]);
  });

  it("records a click from a page we do not have as offsite", async () => {
    const h = harness("ok", "/made-up-page");
    expect((await h.get()).status).toBe(302);
    expect((await h.post()).status).toBe(204);
    expect(h.rows.map((r) => r.traffic_flag)).toEqual(["offsite", "offsite"]);
  });

  it("records an ordinary click with no label", async () => {
    const h = harness("ok");
    await h.get();
    await h.post();
    expect(h.rows.map((r) => r.traffic_flag)).toEqual([null, null]);
  });

  it.each(["address_cap", "hourly_cap", "unavailable"] as const)(
    "sends the visitor on without recording: %s",
    async (decision) => {
      const h = harness(decision);
      const res = await h.get();
      expect(res.status).toBe(302);
      expect(new URL(res.headers.get("location")!).hostname).toBe(
        "www.medichecks.com",
      );
      expect((await h.post()).status).toBe(
        decision === "unavailable" ? 503 : 429,
      );
      expect(h.rows).toHaveLength(0);
    },
  );

  it("passes the three limits and a hash, never the address", async () => {
    const calls: Record<string, unknown>[] = [];
    const decision = await admitClick(
      async (args) => (calls.push(args), { data: "ok", error: null }),
      new Request("http://x", {
        headers: { "cf-connecting-ip": "203.0.113.9" },
      }),
    );
    expect(decision).toBe("ok");
    expect(calls[0]).toMatchObject({
      p_label_over: 20,
      p_address_cap: 200,
      p_hourly_cap: 600,
    });
    expect(calls[0]?.p_ip_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("does not record when the counter fails or answers something else", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const req = new Request("http://x");
    expect(await admitClick(async () => ({ data: null, error: {} }), req)).toBe(
      "unavailable",
    );
    expect(
      await admitClick(async () => ({ data: true, error: null }), req),
    ).toBe("unavailable");
    expect(
      await admitClick(async () => {
        throw new Error("network");
      }, req),
    ).toBe("unavailable");
    quiet.mockRestore();
  });

  it("the Clicks screen takes its numbers from the constants", () => {
    const screen = readFileSync(
      "src/components/control/sections/ClicksSection.tsx",
      "utf8",
    );
    for (const name of [
      "AFFILIATE_CLICKS_PER_WINDOW",
      "AFFILIATE_ADDRESS_CAP",
      "AFFILIATE_HOURLY_CAP",
    ])
      expect(screen).toContain(`{formatInt(${name})}`);
  });
});
