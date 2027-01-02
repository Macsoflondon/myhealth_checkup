import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1.0.19";
import { captureHandler } from "../_shared/testing/capture-handler.ts";
import {
  type Caller,
  SERVICE_KEY,
  userToken,
  withFakeSupabase,
} from "../_shared/testing/admin-scenarios.ts";
import { PROVIDER_PAGES } from "./provider-pages.ts";

const handler = await captureHandler(() => import("./index.ts"));
const IDS = Object.keys(PROVIDER_PAGES);

const saved = Object.fromEntries(
  await Promise.all(
    IDS.map(async (id) => {
      const file = await Deno.open(
        new URL(`./fixtures/${id}-2027-01-02.html.gz`, import.meta.url),
      );
      const text = await new Response(
        file.readable.pipeThrough(new DecompressionStream("gzip")),
      ).text();
      return [new URL(PROVIDER_PAGES[id]!.url).hostname, text] as const;
    }),
  ),
);

interface Write {
  id: string;
  row: Record<string, unknown>;
}

async function refresh(
  options: {
    token?: string;
    caller?: Caller;
    /** Providers whose one visit of today was already made. */
    visited?: Record<
      string,
      { last_status: string; last_error: string | null }
    >;
    columnMissing?: boolean;
    answer?: (url: URL) => Response | null;
  } = {},
) {
  const asked: Array<{ url: string; agent: string | null; redirect: string }> =
    [];
  const results: Write[] = [];
  const claims: string[] = [];
  let result: { status: number; body: Record<string, unknown> } | undefined;
  await withFakeSupabase(
    options.caller ?? {},
    async () => {
      const fake = globalThis.fetch;
      globalThis.fetch = async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        if (url.pathname.endsWith("/provider_ratings")) {
          if (request.method === "GET")
            return options.columnMissing
              ? Response.json(
                  { code: "42703", message: "column does not exist" },
                  { status: 400 },
                )
              : Response.json(
                  IDS.map((provider_id) => ({
                    provider_id,
                    is_provider_stated: false,
                    last_status: "not_checked",
                    last_error: null,
                    ...options.visited?.[provider_id],
                  })),
                );
          const id = url.searchParams.get("provider_id")!.replace("eq.", "");
          const row = (await request.json()) as Record<string, unknown>;
          if (url.searchParams.has("or")) {
            assertStringIncludes(
              url.searchParams.get("or")!,
              `last_attempt_at.lt.${new Date().toISOString().slice(0, 10)}T00:00:00Z`,
            );
            claims.push(id);
            return Response.json(
              options.visited?.[id] ? [] : [{ provider_id: id }],
            );
          }
          results.push({ id, row });
          return new Response(null, { status: 204 });
        }
        if (!url.hostname.endsWith(".test")) {
          asked.push({
            url: url.href,
            agent: request.headers.get("user-agent"),
            redirect: request.redirect,
          });
          return (
            options.answer?.(url) ??
            (url.pathname === "/robots.txt"
              ? new Response("User-agent: *\nDisallow: /cart")
              : new Response(saved[url.hostname]))
          );
        }
        return await fake(input, init);
      };
      const response = await handler(
        new Request("https://test.local/refresh-trustpilot-ratings", {
          method: "POST",
          headers: { Authorization: `Bearer ${options.token ?? SERVICE_KEY}` },
        }),
      );
      result = { status: response.status, body: await response.json() };
    },
    {},
    (url) =>
      url.pathname.endsWith("/auth/v1/admin/users")
        ? Response.json({}, { status: 401 })
        : null,
  );
  return { ...result!, asked, results, claims };
}

const rowOf = (results: Write[], id: string) =>
  results.find((write) => write.id === id)?.row ?? {};

Deno.test(
  "each provider's own page is asked for once, with an honest name, and no review platform",
  async () => {
    const { status, body, asked } = await refresh();
    assertEquals([status, body["checked"]], [200, 4]);
    assertEquals(
      asked.map((call) => call.url),
      IDS.flatMap((id) => {
        const { url } = PROVIDER_PAGES[id]!;
        return [new URL("/robots.txt", url).href, url];
      }),
    );
    for (const { url, agent, redirect } of asked) {
      assertEquals(/trustpilot\.com|feefo\.com|google\.com/.test(url), false);
      assertStringIncludes(agent ?? "", "YourHealthCheckupBot/1.0");
      assertEquals(redirect, "manual");
    }
  },
);

Deno.test("a score is stored as the provider's own statement", async () => {
  const { results } = await refresh();
  assertEquals(
    results.map(({ id, row }) => [
      id,
      row["source"],
      row["rating"],
      row["review_count"],
      row["source_url"],
      row["is_provider_stated"],
      row["last_status"],
    ]),
    [
      [
        "lola-health",
        "trustpilot",
        4.5,
        null,
        "https://lolahealth.com/",
        true,
        "ok",
      ],
      [
        "goodbody-clinic",
        "trustpilot",
        4.8,
        null,
        "https://goodbodyclinic.com/",
        true,
        "ok",
      ],
      [
        "medichecks",
        "feefo",
        4.7,
        null,
        "https://www.medichecks.com/",
        true,
        "ok",
      ],
      [
        "clinilabs",
        "google",
        4.9,
        383,
        "https://www.clinilabs.co.uk/",
        true,
        "ok",
      ],
    ],
  );
  for (const { row } of results)
    assertEquals(
      new Date(String(row["checked_at"])).toISOString().slice(0, 10),
      new Date().toISOString().slice(0, 10),
    );
});

Deno.test(
  "a provider that cannot be read keeps its score and check date, and is named",
  async () => {
    const cases: Array<
      [string, (url: URL) => Response | null, string, string]
    > = [
      [
        "changed page",
        (url) =>
          url.pathname === "/" ? new Response("<p>New look</p>") : null,
        "score_not_found",
        "the page no longer states a score with the name Feefo where it did",
      ],
      [
        "server error",
        (url) =>
          url.pathname === "/" ? new Response("", { status: 503 }) : null,
        "page_unavailable",
        "its page answered HTTP 503",
      ],
      [
        "moved page",
        (url) =>
          url.pathname === "/"
            ? new Response(null, {
                status: 301,
                headers: { Location: "https://www.feefo.com/" },
              })
            : null,
        "page_unavailable",
        "its page answered HTTP 301",
      ],
      [
        "robots.txt refuses",
        (url) =>
          url.pathname === "/robots.txt"
            ? new Response("User-agent: *\nDisallow: /")
            : null,
        "robots_refused",
        "its robots.txt does not allow the page to be read",
      ],
      [
        "robots.txt unreadable",
        (url) =>
          url.pathname === "/robots.txt"
            ? new Response("", { status: 500 })
            : null,
        "page_unavailable",
        "its robots.txt could not be read (HTTP 500)",
      ],
    ];
    for (const [name, answer, lastStatus, reason] of cases) {
      const { status, body, results, asked } = await refresh({
        answer: (url) =>
          url.hostname === "www.medichecks.com" ? answer(url) : null,
      });
      assertEquals([name, status], [name, 502]);
      assertEquals(
        body["error"],
        `Ratings were not fully refreshed. medichecks: ${reason}.`,
      );
      assertEquals(body["rated"], [
        "lola-health",
        "goodbody-clinic",
        "clinilabs",
      ]);
      const { updated_at: _when, ...row } = rowOf(results, "medichecks");
      assertEquals(row, { last_status: lastStatus, last_error: reason });
      const visits = asked.filter(
        (c) => c.url === "https://www.medichecks.com/",
      );
      assertEquals(visits.length, name.startsWith("robots") ? 0 : 1);
    }
  },
);

Deno.test("a second run on the same day asks no provider again", async () => {
  const ok = { last_status: "ok", last_error: null };
  const visited = Object.fromEntries(IDS.map((id) => [id, ok]));
  const again = await refresh({ visited });
  assertEquals(
    [again.status, again.asked, again.results, again.body["skipped"]],
    [200, [], [], IDS],
  );
  // A failure earlier today is still a failure, not a healthy second run.
  const failed = await refresh({
    visited: {
      ...visited,
      medichecks: {
        last_status: "page_unavailable",
        last_error: "its page did not answer",
      },
    },
  });
  assertEquals([failed.status, failed.asked], [502, []]);
  assertStringIncludes(
    String(failed.body["error"]),
    "medichecks: already checked today, and its page did not answer",
  );
});

Deno.test(
  "before the database change it asks nobody and stores nothing",
  async () => {
    const { status, body, asked, results, claims } = await refresh({
      columnMissing: true,
    });
    assertEquals([status, asked, results, claims], [503, [], [], []]);
    assertStringIncludes(String(body["error"]), "has not been applied");
  },
);

Deno.test(
  "only the scheduled call and an admin with two-step sign-in may run it",
  async () => {
    assertEquals((await refresh({ token: userToken("aal2") })).status, 200);
    const cases: Array<[string, Caller, number]> = [
      ["", {}, 401],
      [userToken("aal1"), {}, 403],
      [userToken("aal2"), { isAdmin: false }, 403],
    ];
    for (const [token, caller, status] of cases) {
      const result = await refresh({ token, caller });
      assertEquals(
        [result.status, result.asked, result.claims, result.results],
        [status, [], [], []],
      );
    }
  },
);
