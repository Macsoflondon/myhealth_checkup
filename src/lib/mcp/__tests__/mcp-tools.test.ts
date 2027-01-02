import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { migrationFile, newestDefinition } from "@/test/migration-file";

type Result = {
  data?: unknown;
  error?: { message: string } | null;
  count?: number | null;
};
type Call = { table: string; method: string; args: unknown[] };

const state: {
  calls: Call[];
  tables: Record<string, Result[]>;
  rpc: Record<string, Result>;
  rpcCalls: Array<{ fn: string; args: unknown }>;
} = { calls: [], tables: {}, rpc: {}, rpcCalls: [] };

function builder(table: string) {
  const b: Record<string, unknown> = {};
  const record =
    (method: string) =>
    (...args: unknown[]) => {
      state.calls.push({ table, method, args });
      return b;
    };
  for (const m of [
    "select",
    "insert",
    "upsert",
    "delete",
    "eq",
    "neq",
    "in",
    "or",
    "gte",
    "lte",
    "lt",
    "is",
    "not",
    "order",
    "limit",
    "range",
    "maybeSingle",
    "single",
    "ilike",
  ])
    b[m] = record(m);
  b.then = (resolve: (r: Result) => unknown) => {
    const queue = state.tables[table] ?? [];
    const next =
      queue.length > 1
        ? queue.shift()!
        : (queue[0] ?? { data: null, error: null });
    return Promise.resolve({ error: null, ...next }).then(resolve);
  };
  return b;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (t: string) => builder(t),
    rpc: (fn: string, args: unknown) => {
      state.rpcCalls.push({ fn, args });
      return Promise.resolve({
        error: null,
        ...(state.rpc[fn] ?? { data: null }),
      });
    },
  }),
}));

import {
  accreditationStatus,
  escapeLike,
  ilikeContains,
  maskPii,
  truncate,
  withAccreditation,
} from "../shared";
import listProviders from "../tools/list-providers";
import searchTests from "../tools/search-tests";
import getTest, { testLimitations } from "../tools/get-test";
import saveFavourite from "../tools/save-favourite";
import listMyFavourites from "../tools/list-my-favourites";
import removeFavourite from "../tools/remove-favourite";
import listCategories from "../tools/list-categories";
import getProvider from "../tools/get-provider";
import compareTests, { biomarkerOverlap } from "../tools/compare-tests";
import findTestsByBiomarker from "../tools/find-tests-by-biomarker";
import getPriceMovements from "../tools/get-price-movements";
import getPerformanceSummary from "../tools/get-performance-summary";
import getBusinessSummary from "../tools/get-business-summary";
import getPlatformHealth from "../tools/get-platform-health";
import getAdminAuditTrail from "../tools/get-admin-audit-trail";
import getSecurityPosture from "../tools/get-security-posture";
import listScraperAlerts from "../tools/list-scraper-alerts";
import getCatalogueCoverage from "../tools/get-catalogue-coverage";
import listStaleTests from "../tools/list-stale-tests";
import getDataQuality from "../tools/get-data-quality";
import getAffiliatePerformance from "../tools/get-affiliate-performance";

const USER = "11111111-1111-4111-8111-111111111111";
const T1 = "22222222-2222-4222-8222-222222222222";
const T2 = "33333333-3333-4333-8333-333333333333";

function ctx(authenticated = true): ToolContext {
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => (authenticated ? USER : undefined),
    getToken: () => "token",
  } as unknown as ToolContext;
}

type Handler = (
  args: unknown,
  c: ToolContext,
) => Promise<{
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content: Array<{ text: string }>;
}>;
const run = (tool: { handler: unknown }, args: unknown, c = ctx()) =>
  (tool.handler as Handler)(args, c);

beforeEach(() => {
  // publishableKey() throws when no key is set, and CI sets none. The client
  // is mocked above, so any non-empty value will do.
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "test-publishable-key");
  state.calls = [];
  state.tables = {};
  state.rpc = {};
  state.rpcCalls = [];
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("shared helpers", () => {
  it("escapes LIKE wildcards and quotes PostgREST operands", () => {
    expect(escapeLike("50%_a\\b")).toBe("50\\%\\_a\\\\b");
    expect(ilikeContains('b12, "x"')).toBe('"%b12, \\"x\\"%"');
  });
  it("truncates and masks emails and IPs", () => {
    expect(truncate("x".repeat(300))?.length).toBe(200);
    expect(maskPii("hit from 10.0.0.1 by a.b@c.com")).toBe(
      "hit from [ip masked] by [email masked]",
    );
  });
  it("derives accreditation_status from the flags", () => {
    expect(
      accreditationStatus({
        lab_ukas_accredited: true,
        lab_cqc_regulated: true,
        lab_iso15189: null,
      }),
    ).toBe("confirmed");
    expect(
      accreditationStatus({
        lab_ukas_accredited: true,
        lab_cqc_regulated: true,
        lab_iso15189: true,
      }),
    ).toBe("confirmed");
    expect(
      accreditationStatus({
        lab_ukas_accredited: null,
        lab_cqc_regulated: true,
        lab_iso15189: null,
      }),
    ).toBe("not_confirmed");
    expect(accreditationStatus({})).toBe("not_confirmed");
    expect(
      accreditationStatus({
        lab_ukas_accredited: true,
        lab_cqc_regulated: true,
        lab_iso15189: false,
      }),
    ).toBe("failed");
    expect(
      accreditationStatus({
        lab_ukas_accredited: null,
        lab_cqc_regulated: false,
        lab_iso15189: null,
      }),
    ).toBe("failed");
    expect(withAccreditation({ id: "a" })).toEqual({
      id: "a",
      lab_ukas_accredited: null,
      lab_cqc_regulated: null,
      lab_iso15189: null,
      accreditation_status: "not_confirmed",
    });
  });
});

describe("public tools", () => {
  it("list_providers lists every provider with flags and status", async () => {
    state.rpc.mcp_list_providers = {
      data: [
        {
          provider_id: "randox",
          provider_name: "Randox",
          test_count: "60",
          lab_ukas_accredited: true,
          lab_cqc_regulated: true,
          lab_iso15189: true,
          latest_updated_at: "2026-09-30",
        },
        {
          provider_id: "x",
          provider_name: "X",
          test_count: 5,
          lab_ukas_accredited: null,
          lab_cqc_regulated: true,
          lab_iso15189: null,
          latest_updated_at: null,
        },
      ],
    };
    const r = await run(listProviders, {});
    const s = r.structuredContent!;
    const providers = s.providers as Array<{
      provider_id: string;
      test_count: number;
      accreditation_status: string;
      lab_ukas_accredited: boolean | null;
    }>;
    expect(providers.length).toBe(2);
    expect(providers[0]).toMatchObject({
      provider_id: "randox",
      test_count: 60,
      accreditation_status: "confirmed",
    });
    expect(providers[1]).toMatchObject({
      provider_id: "x",
      accreditation_status: "not_confirmed",
      lab_ukas_accredited: null,
    });
    expect(s.excluded_providers).toBeUndefined();
  });

  it("search_tests escapes the keyword, filters, sorts and counts", async () => {
    state.tables.unified_provider_tests = [{ data: [{ id: T1 }], count: 42 }];
    const r = await run(searchTests, {
      query: "50%",
      sort: "biomarkers_desc",
      limit: 10,
      offset: 0,
      include_addons: false,
      min_biomarkers: 5,
      collection: "home_kit",
    });
    expect(r.structuredContent!.total_matches).toBe(42);
    const or = state.calls.find((c) => c.method === "or");
    expect(or?.args[0]).toContain("description.ilike");
    expect(or?.args[0]).toContain("\\\\%");
    const order = state.calls.find((c) => c.method === "order");
    expect(order?.args[0]).toBe("biomarker_count");
    expect(
      state.calls.some(
        (c) => c.method === "eq" && c.args[0] === "home_kit_available",
      ),
    ).toBe(true);
    expect(
      state.calls.some(
        (c) => c.method === "gte" && c.args[0] === "biomarker_count",
      ),
    ).toBe(true);
  });

  it("get_test uses explicit columns and reports limitations", async () => {
    state.tables.unified_provider_tests = [
      {
        data: {
          id: T1,
          price: 1,
          total_expected_cost: null,
          biomarker_count: 10,
          biomarkers_listed: 4,
          url_verified: null,
          collection_fee_type: null,
          turnaround_days_text: null,
        },
      },
    ];
    const r = await run(getTest, { id: T1 });
    const sel = state.calls.find((c) => c.method === "select");
    expect(sel?.args[0]).not.toBe("*");
    expect(
      (r.structuredContent!.limitations as string[]).length,
    ).toBeGreaterThanOrEqual(5);
    expect(
      testLimitations({
        price: 50,
        total_expected_cost: 50,
        biomarker_count: 3,
        biomarkers_listed: 3,
        url_verified: true,
        collection_fee_type: "none",
        turnaround_days_text: "2 days",
      }),
    ).toEqual([]);
  });

  it("words an incomplete list's count as the provider does", () => {
    const only = (over: Record<string, unknown>) =>
      testLimitations({
        price: 50,
        total_expected_cost: 50,
        biomarker_count: 150,
        biomarkers_listed: 40,
        url_verified: true,
        collection_fee_type: "none",
        turnaround_days_text: "2 days",
        ...over,
      });
    expect(only({ biomarker_count_qualifier: "up to" })).toEqual([
      "Only 40 of up to 150 biomarkers are listed by name; the list is incomplete.",
    ]);
    expect(only({ measurement_type: "allergens" })).toEqual([
      "Only 40 of 150 allergens are listed by name; the list is incomplete.",
    ]);
    expect(only({})).toEqual([
      "Only 40 of 150 biomarkers are listed by name; the list is incomplete.",
    ]);
  });

  it("get_test gives the words for a list that names a panel", () => {
    const words = "21 tests listed, including 1 panel";
    const limits = (panel_label: string | null) =>
      testLimitations({
        price: 50,
        total_expected_cost: 50,
        biomarker_count: 21,
        biomarkers_listed: 21,
        url_verified: true,
        collection_fee_type: "none",
        turnaround_days_text: "2 days",
        panel_label,
      });
    expect(limits(null)).toEqual([]);
    expect(limits(words)).toHaveLength(1);
    expect(limits(words)[0]).toContain(words);
  });

  it("every tool that gives a count asks for its word, unit and foods", async () => {
    const row = { id: T1, biomarker_count: 150, biomarkers_list: [] };
    state.tables.unified_provider_tests = [
      { data: row },
      { data: [row] },
      { data: [row, { ...row, id: T2 }] },
    ];
    await run(getTest, { id: T1 });
    await run(searchTests, { sort: "price_asc", limit: 5, offset: 0 });
    await run(compareTests, { test_ids: [T1, T2] });
    const selects = state.calls.filter((c) => c.method === "select");
    expect(selects).toHaveLength(3);
    for (const { args } of selects)
      for (const column of [
        "biomarker_count_qualifier",
        "measurement_type",
        "food_count",
        "panel_label",
      ])
        expect(String(args[0])).toContain(column);
  });

  it("list_categories returns slugs", async () => {
    state.rpc.mcp_list_categories = {
      data: [
        {
          slug: "thyroid",
          name: "Thyroid",
          active_tests: "12",
          providers: "4",
        },
      ],
    };
    const r = await run(listCategories, {});
    expect(r.structuredContent!.categories).toEqual([
      { slug: "thyroid", name: "Thyroid", active_tests: 12, providers: 4 },
    ]);
  });

  it("get_provider returns unconfirmed and failed providers with their status", async () => {
    state.rpc.mcp_get_provider = {
      data: {
        provider_id: "x",
        lab_ukas_accredited: null,
        lab_cqc_regulated: true,
        lab_iso15189: null,
      },
    };
    const unconfirmed = await run(getProvider, { provider_id: "x" });
    expect(unconfirmed.isError).toBeUndefined();
    expect(
      (
        unconfirmed.structuredContent!.provider as {
          accreditation_status: string;
        }
      ).accreditation_status,
    ).toBe("not_confirmed");
    state.rpc.mcp_get_provider = {
      data: {
        provider_id: "y",
        lab_ukas_accredited: false,
        lab_cqc_regulated: true,
        lab_iso15189: null,
      },
    };
    expect(
      (
        (await run(getProvider, { provider_id: "y" })).structuredContent!
          .provider as { accreditation_status: string }
      ).accreditation_status,
    ).toBe("failed");
    state.rpc.mcp_get_provider = {
      data: {
        provider_id: "randox",
        lab_ukas_accredited: true,
        lab_cqc_regulated: true,
        lab_iso15189: true,
      },
    };
    expect(
      (await run(getProvider, { provider_id: "randox" })).isError,
    ).toBeUndefined();
  });

  it("compare_tests returns shared and unique biomarkers", async () => {
    state.tables.unified_provider_tests = [
      {
        data: [
          { id: T1, biomarkers_list: ["TSH", "Free T4", "Ferritin"] },
          { id: T2, biomarkers_list: ["tsh", "Free T4", "B12"] },
        ],
      },
    ];
    const r = await run(compareTests, { test_ids: [T1, T2] });
    expect(r.structuredContent!.shared_biomarkers).toEqual(["TSH", "Free T4"]);
    expect(r.structuredContent!.unique_biomarkers).toEqual({
      [T1]: ["Ferritin"],
      [T2]: ["B12"],
    });
    expect(biomarkerOverlap([]).shared).toEqual([]);
  });

  it("find_tests_by_biomarker passes filters to SQL", async () => {
    state.rpc.mcp_find_tests_by_biomarker = {
      data: { total_matches: 1, tests: [{ id: T1 }] },
    };
    const r = await run(findTestsByBiomarker, {
      biomarker: "ferritin",
      max_price: 50,
      limit: 25,
    });
    expect(r.structuredContent!.total_matches).toBe(1);
    expect(state.rpcCalls[0].args).toEqual({
      p_name: "ferritin",
      p_max_price: 50,
      p_limit: 25,
    });
  });

  it("find_tests_by_biomarker attaches provider flags and status without filtering", async () => {
    state.rpc.mcp_find_tests_by_biomarker = {
      data: {
        total_matches: 2,
        tests: [
          { id: T1, provider_id: "randox" },
          { id: T2, provider_id: "lml" },
        ],
      },
    };
    state.rpc.mcp_list_providers = {
      data: [
        {
          provider_id: "randox",
          lab_ukas_accredited: true,
          lab_cqc_regulated: true,
          lab_iso15189: true,
        },
        {
          provider_id: "lml",
          lab_ukas_accredited: null,
          lab_cqc_regulated: null,
          lab_iso15189: null,
        },
      ],
    };
    const r = await run(findTestsByBiomarker, {
      biomarker: "ferritin",
      limit: 25,
    });
    const tests = r.structuredContent!.tests as Array<{
      accreditation_status: string;
    }>;
    expect(tests.map((t) => t.accreditation_status)).toEqual([
      "confirmed",
      "not_confirmed",
    ]);
  });

  it("search_tests keeps unaccredited providers and adds status", async () => {
    state.tables.unified_provider_tests = [
      {
        data: [
          {
            id: T1,
            lab_ukas_accredited: true,
            lab_cqc_regulated: true,
            lab_iso15189: null,
          },
          {
            id: T2,
            lab_ukas_accredited: null,
            lab_cqc_regulated: false,
            lab_iso15189: null,
          },
        ],
        count: 2,
      },
    ];
    const r = await run(searchTests, {
      sort: "price_asc",
      limit: 10,
      offset: 0,
      include_addons: false,
    });
    const results = r.structuredContent!.results as Array<{
      accreditation_status: string;
    }>;
    expect(results.map((t) => t.accreditation_status)).toEqual([
      "confirmed",
      "failed",
    ]);
    const sel = state.calls.find((c) => c.method === "select");
    expect(sel?.args[0]).toContain("lab_ukas_accredited");
  });
});

describe("favourites", () => {
  it("save_favourite looks up catalogue values and upserts on the unique constraint", async () => {
    state.tables.unified_provider_tests = [
      {
        data: {
          id: T1,
          test_name: "Thyroid",
          provider_name: "Randox",
          category_primary: "thyroid",
          price: 39,
        },
      },
    ];
    state.tables.favorites = [
      { data: null },
      { data: { id: "f1", test_id: T1 } },
    ];
    const r = await run(saveFavourite, { test_id: T1 });
    expect(r.isError).toBeUndefined();
    const upsert = state.calls.find((c) => c.method === "upsert");
    expect(upsert?.args[0]).toMatchObject({
      user_id: USER,
      test_id: T1,
      name: "Thyroid",
      provider: "Randox",
      price: 39,
    });
    expect(upsert?.args[1]).toEqual({
      onConflict: "user_id,test_id",
      ignoreDuplicates: true,
    });
  });

  it("save_favourite is idempotent when called twice", async () => {
    state.tables.unified_provider_tests = [
      {
        data: {
          id: T1,
          test_name: "T",
          provider_name: "P",
          category_primary: null,
          price: 1,
        },
      },
    ];
    state.tables.favorites = [{ data: { id: "f1", test_id: T1 } }];
    const a = await run(saveFavourite, { test_id: T1 });
    const b = await run(saveFavourite, { test_id: T1 });
    expect(a.structuredContent).toEqual(b.structuredContent);
  });

  it("save_favourite requires sign-in and rejects unknown tests", async () => {
    expect(
      (await run(saveFavourite, { test_id: T1 }, ctx(false))).isError,
    ).toBe(true);
    state.tables.unified_provider_tests = [{ data: null }];
    expect((await run(saveFavourite, { test_id: T1 })).isError).toBe(true);
  });

  it("list_my_favourites flags price changes", async () => {
    state.tables.favorites = [
      { data: [{ id: "f", test_id: T1, price: 40, created_at: "x" }] },
    ];
    state.tables.unified_provider_tests = [
      {
        data: [
          {
            id: T1,
            price: 45,
            total_expected_cost: 45,
            updated_at: "2026-09-30",
          },
        ],
      },
    ];
    const r = await run(listMyFavourites, { limit: 10 });
    const f = (
      r.structuredContent!.favourites as Array<Record<string, unknown>>
    )[0];
    expect(f.price_changed).toBe(true);
    expect(f.updated_at).toBe("2026-09-30");
  });

  it("search_tests answers an empty page past the last match, with the total", async () => {
    state.tables.unified_provider_tests = [
      {
        data: null,
        error: {
          code: "PGRST103",
          message: "Requested range not satisfiable",
        } as { message: string },
      },
      { data: null, count: 3 },
    ];
    const r = await run(searchTests, {
      sort: "price_asc",
      limit: 5,
      offset: 50,
    });
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent).toMatchObject({
      total_matches: 3,
      offset: 50,
      results: [],
    });
  });

  it("search_tests says so when the total past the last match cannot be read", async () => {
    state.tables.unified_provider_tests = [
      {
        data: null,
        error: {
          code: "PGRST103",
          message: "Requested range not satisfiable",
        } as { message: string },
      },
      { data: null, error: { message: "secret detail" } },
    ];
    const r = await run(searchTests, {
      sort: "price_asc",
      limit: 5,
      offset: 50,
    });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r)).not.toContain("secret detail");
  });

  it("a saved test says when its total leaves out the blood draw", async () => {
    state.tables.favorites = [
      { data: [{ id: "f", test_id: T1, price: 19, created_at: "x" }] },
    ];
    state.tables.unified_provider_tests = [
      {
        data: [
          {
            id: T1,
            price: 19,
            total_expected_cost: 19,
            collection_fee_type: "self_arranged",
            collection_fee_amount: 35,
          },
        ],
      },
    ];
    const { favourites, note } = (await run(listMyFavourites, { limit: 10 }))
      .structuredContent as { favourites: unknown[]; note: string };
    expect(favourites[0]).toMatchObject({
      collection_fee_type: "self_arranged",
      collection_fee_amount: 35,
    });
    expect(note).toMatch(/self_arranged or varies.*leaves out the blood draw/);
  });

  it("remove_favourite scopes the delete to the caller", async () => {
    state.tables.favorites = [{ data: [{ id: "f" }] }];
    const r = await run(removeFavourite, { test_id: T1 });
    expect(r.structuredContent!.removed).toBe(1);
    expect(
      state.calls.some(
        (c) =>
          c.method === "eq" && c.args[0] === "user_id" && c.args[1] === USER,
      ),
    ).toBe(true);
    expect(removeFavourite.annotations?.destructiveHint).toBe(true);
  });
});

const healthFigures = (over: Record<string, unknown> = {}) => ({
  measured_at: new Date().toISOString(),
  checks: [
    {
      check_id: "cron:promote-provider-tests",
      label: "Scheduled job promote-provider-tests",
      status: "down",
      detail: "d".repeat(500),
      consecutive_failures: 3,
      failing_since: "2026-12-29T06:00:00+00:00",
      last_checked_at: new Date().toISOString(),
    },
  ],
  incidents: { critical: 0, high: 1, medium: 0, low: 0 },
  open_alerts: 2,
  catalogue: {
    listed_tests: 765,
    providers: 9,
    master_tests: 750,
    provider_links: 853,
  },
  price_syncs: { runs: 64, failed: 0, partial: 0, last_started_at: null },
  ...over,
});
const syncRow = (provider_id: string, status: string) => ({
  provider_id,
  active_tests: 44,
  last_cycle: {
    status,
    started_at: new Date().toISOString(),
    finished_at: new Date().toISOString(),
  },
  next_scheduled_at: null,
  queued_jobs: 0,
});

const adminTools: Array<
  [
    string,
    { handler: unknown; annotations?: { readOnlyHint?: boolean } },
    unknown,
  ]
> = [
  [
    "get_price_movements",
    getPriceMovements,
    { days: 30, direction: "up", min_change_percentage: 5, limit: 10 },
  ],
  ["get_performance_summary", getPerformanceSummary, { days: 7, limit: 20 }],
  ["get_business_summary", getBusinessSummary, { days: 90 }],
  ["get_platform_health", getPlatformHealth, { hours: 72 }],
  ["get_admin_audit_trail", getAdminAuditTrail, { days: 14, limit: 50 }],
  ["get_security_posture", getSecurityPosture, { days: 7 }],
  [
    "list_scraper_alerts",
    listScraperAlerts,
    { include_acknowledged: false, limit: 50 },
  ],
  ["get_catalogue_coverage", getCatalogueCoverage, { stale_after_days: 30 }],
  ["list_stale_tests", listStaleTests, { stale_after_days: 30, limit: 50 }],
  ["get_data_quality", getDataQuality, { sample_size: 5 }],
  ["get_affiliate_performance", getAffiliatePerformance, { days: 30 }],
];

describe("admin tools", () => {
  it("get_affiliate_performance aggregates in SQL with provider filter", async () => {
    state.rpc.has_role = { data: true };
    state.rpc.affiliate_performance = { data: { totals: { clicks: 4 } } };
    const r = await run(getAffiliatePerformance, {
      days: 7,
      provider: "randox",
    });
    const call = state.rpcCalls.find((c) => c.fn === "affiliate_performance");
    const a = call?.args as {
      p_from: string;
      p_to: string;
      p_provider: string;
    };
    expect(a.p_provider).toBe("randox");
    expect(Date.parse(a.p_to) - Date.parse(a.p_from)).toBe(7 * 86_400_000);
    expect(r.structuredContent?.totals).toEqual({ clicks: 4 });
  });

  it.each(adminTools)(
    "%s is read-only and denies non-admins with a logged attempt",
    async (name, tool, args) => {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      state.rpc.has_role = { data: false };
      const r = await run(tool, args);
      expect(r.isError).toBe(true);
      expect(r.content[0].text).toMatch(/permission/);
      expect(state.rpcCalls).toContainEqual({
        fn: "mcp_log_denied_tool_call",
        args: { p_tool: name },
      });
      expect(state.calls.some((c) => c.table === "admin_activity_log")).toBe(
        false,
      );
    },
  );

  it.each(adminTools)(
    "%s logs before returning data for admins",
    async (name, tool, args) => {
      state.rpc.has_role = { data: true };
      // The health tool gives nothing when its figures could not be read.
      state.rpc.admin_platform_health = { data: healthFigures() };
      state.rpc.admin_price_sync_status = { data: [] };
      const r = await run(tool, args);
      expect(r.isError).toBeUndefined();
      const insert = state.calls.find(
        (c) => c.table === "admin_activity_log" && c.method === "insert",
      );
      expect((insert?.args[0] as { action: string }).action).toBe(
        `mcp.${name}`,
      );
    },
  );

  it("returns no data when the audit write fails", async () => {
    state.rpc.has_role = { data: true };
    state.rpc.mcp_business_summary = { data: { orders_total: 3 } };
    state.tables.admin_activity_log = [{ error: { message: "rls" } }];
    const r = await run(getBusinessSummary, { days: 30 });
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toBeUndefined();
  });

  it("get_business_summary counts confirmed subscribers only", async () => {
    state.rpc.has_role = { data: true };
    await run(getBusinessSummary, { days: 30 });
    // Every count of the table asks for one status: active.
    const calls = state.calls.filter(
      (call) => call.table === "newsletter_subscribers",
    );
    expect(calls.filter((call) => call.method === "select")).toHaveLength(1);
    expect(calls.filter((call) => /^n?eq$/.test(call.method))).toEqual([
      {
        table: "newsletter_subscribers",
        method: "eq",
        args: ["status", "active"],
      },
    ]);
  });

  it("get_price_movements passes provider, direction and threshold to SQL", async () => {
    state.rpc.has_role = { data: true };
    await run(getPriceMovements, {
      days: 30,
      provider: "randox",
      direction: "down",
      min_change_percentage: 10,
      limit: 5,
    });
    expect(
      state.rpcCalls.find((c) => c.fn === "mcp_price_movements")?.args,
    ).toEqual({
      p_days: 30,
      p_provider: "randox",
      p_direction: "down",
      p_min_change_percentage: 10,
      p_limit: 5,
    });
  });

  it("get_security_posture masks IPs and emails in incidents", async () => {
    state.rpc.has_role = { data: true };
    state.tables.soc_incidents = [
      {
        data: [
          {
            id: "i",
            severity: "high",
            entity: "192.168.1.9",
            title: "login by a@b.co",
          },
        ],
      },
    ];
    const r = await run(getSecurityPosture, { days: 7 });
    const inc = (
      r.structuredContent!.open_incidents as Array<{
        entity: string;
        title: string;
      }>
    )[0];
    expect(inc.entity).toBe("[ip masked]");
    expect(inc.title).toBe("login by [email masked]");
  });

  it("get_security_posture and get_catalogue_coverage count past the first 1,000 rows", async () => {
    const page = (n: number, row: Record<string, unknown>) => ({
      data: Array.from({ length: n }, (_, i) => ({ id: `r${i}`, ...row })),
    });
    state.rpc.has_role = { data: true };
    state.tables.csp_reports = [
      page(1000, { violated_directive: "img-src" }),
      page(388, { violated_directive: "script-src" }),
    ];
    state.tables.soc_incidents = [page(130, { severity: "low" })];
    const posture = (await run(getSecurityPosture, { days: 90 }))
      .structuredContent!;
    expect(posture.csp_reports_total).toBe(1388);
    expect(posture.csp_reports_by_directive).toEqual({
      "img-src": 1000,
      "script-src": 388,
    });
    expect(posture.open_incidents_total).toBe(130);
    expect(posture.open_incidents).toHaveLength(100);

    state.tables.provider_tests = [
      page(1000, { provider_id: "randox" }),
      page(5, { provider_id: "medichecks" }),
    ];
    state.tables.category_test_mapping = [
      page(1000, { provider_test_id: "r1" }),
      page(639, { provider_test_id: "r2" }),
    ];
    state.tables.categories = [{ data: null, count: 16 }];
    const coverage = (await run(getCatalogueCoverage, { stale_after_days: 30 }))
      .structuredContent!;
    expect(coverage).toMatchObject({
      total_active_tests: 1005,
      category_test_mappings: 1639,
      active_categories: 16,
    });
  });

  it("list_scraper_alerts truncates messages", async () => {
    state.rpc.has_role = { data: true };
    state.tables.scraper_alerts = [
      { data: [{ id: "a", message: "m".repeat(500) }], count: 1 },
    ];
    const r = await run(listScraperAlerts, {
      include_acknowledged: false,
      limit: 5,
    });
    expect(
      (r.structuredContent!.alerts as Array<{ message: string }>)[0].message
        .length,
    ).toBe(200);
  });

  it("get_platform_health gives the score Crux Control shows, with each reason", async () => {
    state.rpc.has_role = { data: true };
    state.rpc.admin_platform_health = { data: healthFigures() };
    state.rpc.admin_price_sync_status = {
      data: [syncRow("randox", "error"), syncRow("medichecks", "success")],
    };
    state.rpc.mcp_platform_health_counts = { data: { providers: [] } };
    const r = await run(getPlatformHealth, { hours: 24 });
    const out = r.structuredContent as {
      health_score: number;
      health_state: string;
      health_reasons: { label: string; detail: string; points_lost: number }[];
      checks_down: { check_id: string; detail: string }[];
      price_syncs: { provider_id: string; problem: string | null }[];
      open_incidents: { high: number };
    };
    // 100, less 20 for the high incident, 10 for Randox and 8 for the job.
    expect([out.health_score, out.health_state]).toEqual([62, "warn"]);
    expect(
      out.health_reasons.map((reason) => [reason.label, reason.points_lost]),
    ).toEqual([
      ["1 high incident open", 20],
      ["Randox Health prices may be out of date", 10],
      ["Scheduled job promote-provider-tests", 8],
    ]);
    expect(out.health_reasons[2].detail.length).toBe(200);
    expect(out.checks_down[0].detail.length).toBe(200);
    expect(
      out.price_syncs.map((row) => [row.provider_id, !!row.problem]),
    ).toEqual([
      ["randox", true],
      ["medichecks", false],
    ]);
    expect(out.open_incidents.high).toBe(1);
    // The abandoned table is gone from the tool.
    expect(state.calls.some((call) => call.table === "scraping_jobs")).toBe(
      false,
    );
  });

  it("get_platform_health gives no score when a figure could not be read", async () => {
    state.rpc.has_role = { data: true };
    state.rpc.admin_platform_health = { data: healthFigures() };
    state.rpc.admin_price_sync_status = {
      data: null,
      error: { message: "Two-step sign-in required" },
    };
    const r = await run(getPlatformHealth, { hours: 24 });
    expect(r.isError).toBe(true);
    expect(r.structuredContent?.health_score).toBeUndefined();
    expect(JSON.stringify(r.content)).toContain("Two-step sign-in required");
  });

  it("get_platform_health reports SQL counts including in-progress", async () => {
    state.rpc.has_role = { data: true };
    state.rpc.admin_platform_health = { data: healthFigures() };
    state.rpc.admin_price_sync_status = { data: [] };
    state.rpc.mcp_platform_health_counts = {
      data: {
        providers: [
          { provider_id: "randox", success: 3, failure: 0, in_progress: 1 },
        ],
      },
    };
    const r = await run(getPlatformHealth, { hours: 24 });
    expect(
      (r.structuredContent!.providers as Array<{ in_progress: number }>)[0]
        .in_progress,
    ).toBe(1);
  });
});

describe("migration: mcp_log_denied_tool_call", () => {
  it("matches the hardened production version", () => {
    const body = newestDefinition("public.mcp_log_denied_tool_call");
    expect(body).toContain("SECURITY DEFINER");
    expect(body).toContain("'^[a-z_]{1,60}$'");
    expect(body).toContain("v_tool := 'unknown'");
    expect(body).toContain("interval '10 minutes'");
    // At most 20 rows an hour from one account, added by a later migration.
    expect(body).toMatch(/interval '1 hour'\s*\) >= 20 THEN/);
    expect(body).toContain("IF auth.uid() IS NULL");
  });

  it("came without a second rule on favourites", async () => {
    const { readFileSync } = await import("node:fs");
    expect(
      readFileSync(migrationFile("mcp_server_upgrade"), "utf8"),
    ).not.toContain("favorites_user_id_test_id_key");
  });
});
