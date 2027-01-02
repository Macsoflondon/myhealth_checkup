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
    /** Providers with no row in the table. */
    missing?: string[];
    columnMissing?: boolean;
    answer?: (url: URL) => Response | null;
  } = {},
) {
  const asked: Array<{ url: string; agent: string | null; redirect: string }> =
    [];
  const results: Write[] = [];
  const attempts: string[] = [];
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
                  })),
                );
          const id = url.searchParams.get("provider_id")!.replace("eq.", "");
          const row = (await request.json()) as Record<string, unknown>;
          if (row["last_status"] === "started") {
            // The row is found by its provider alone: no filter on the time of
            // the last check may keep a run from reading the page.
            assertEquals([...url.searchParams.keys()].sort(), [
              "provider_id",
              "select",
            ]);
            attempts.push(id);
            return Response.json(
              options.missing?.includes(id) ? [] : [{ provider_id: id }],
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
  return { ...result!, asked, results, attempts };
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

Deno.test(
  "a second run six hours later reads every provider again, once",
  async () => {
    const first = await refresh();
    const second = await refresh({
      answer: (url) =>
        url.href === "https://www.medichecks.com/"
          ? new Response(
              saved[url.hostname]!.replace(/4\.7(\s*\/\s*5)/g, "4.6$1"),
            )
          : null,
    });
    for (const run of [first, second]) {
      assertEquals([run.status, run.body["rated"]], [200, IDS]);
      assertEquals(run.attempts, IDS);
      for (const id of IDS)
        assertEquals(
          run.asked.filter((call) => call.url === PROVIDER_PAGES[id]!.url)
            .length,
          1,
        );
    }
    // The new score and a later check date are stored, not skipped.
    assertEquals(
      [first, second].map((run) => rowOf(run.results, "medichecks")["rating"]),
      [4.7, 4.6],
    );
    for (const id of IDS)
      assertEquals(
        String(rowOf(second.results, id)["checked_at"]) >
          String(rowOf(first.results, id)["checked_at"]),
        true,
      );
  },
);

Deno.test(
  "a failed run does not stop the next one, or carry its error into it",
  async () => {
    const down = await refresh({
      answer: (url) =>
        url.hostname === "www.medichecks.com"
          ? new Response("", { status: 503 })
          : null,
    });
    assertEquals(down.status, 502);
    const next = await refresh();
    assertEquals([next.status, next.body["rated"]], [200, IDS]);
    assertEquals(rowOf(next.results, "medichecks")["last_error"], null);
  },
);

Deno.test("a provider without a row is named and not visited", async () => {
  const { status, body, asked } = await refresh({ missing: ["clinilabs"] });
  assertEquals(status, 502);
  assertEquals(
    body["error"],
    "Ratings were not fully refreshed. clinilabs: it has no row in the ratings table.",
  );
  assertEquals(
    asked.some((call) => call.url.includes("clinilabs")),
    false,
  );
});

Deno.test(
  "before the database change it asks nobody and stores nothing",
  async () => {
    const { status, body, asked, results, attempts } = await refresh({
      columnMissing: true,
    });
    assertEquals([status, asked, results, attempts], [503, [], [], []]);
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
        [result.status, result.asked, result.attempts, result.results],
        [status, [], [], []],
      );
    }
  },
);
