import { allRows } from "../../../supabase/functions/_shared/all-rows";
import { providerName } from "@/lib/os/format";
import { AI_TOOLS, LEFT_OUT_DAYS, type AiLeftOut } from "./ai-left-out";
import { alertSubject, alertWords } from "./alert-words";
import {
  EXPORT_DATASETS,
  EXPORT_ROW_CAP,
  likeLiteral,
  UUID_PATTERN,
  type AdminSearchGroup,
  type AdminSearchHit,
  type ExportDatasetId,
} from "./control-data";
import {
  pagePathOnly,
  qualifiedClicks,
  type ClickRow,
} from "./qualified-clicks";

const PAGE = 1000;
const HITS = 10;

type Row = Record<string, unknown>;
type Reply = PromiseLike<{ data: unknown; error: unknown }>;

async function admin() {
  const { supabaseAdmin } =
    await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/**
 * Reads every row, 1,000 at a time: Supabase returns no more in one answer.
 * The pages are cut by position, so the caller must sort by something no two
 * rows share, and leave out rows written after the export began. Otherwise a
 * row on a page edge is read twice or missed.
 */
export async function readPaged(
  page: (from: number, to: number) => Reply,
): Promise<{ rows: Row[]; capped: boolean }> {
  const rows: Row[] = [];
  for (let from = 0; from < EXPORT_ROW_CAP; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error("The database could not be read. Try again.");
    const batch = (data ?? []) as Row[];
    rows.push(...batch);
    if (batch.length < PAGE) return { rows, capped: false };
  }
  return { rows, capped: true };
}

/** Page labels a sync has mistaken for biomarkers (service-role table). */
export async function readJunkScrapeLabels(): Promise<string[]> {
  const db = await admin();
  // A part of the list would let a page label through as a biomarker.
  const rows = await allRows<{ label: string }>((from, to) =>
    db
      .from("known_scrape_junk_labels")
      .select("label")
      .order("label")
      .range(from, to),
  ).catch(() => {
    throw new Error("Junk label read failed");
  });
  return rows.map((row) => row.label);
}

export async function readExport(
  dataset: ExportDatasetId,
): Promise<{ rows: Row[]; capped: boolean }> {
  const db = await admin();
  const columns = EXPORT_DATASETS[dataset].columns.join(",");
  const startedAt = new Date().toISOString();
  switch (dataset) {
    case "tests_master":
      return readPaged((from, to) =>
        db.from("tests_master").select(columns).order("id").range(from, to),
      );
    case "provider_tests":
      return readPaged((from, to) =>
        db.from("provider_tests").select(columns).order("id").range(from, to),
      );
    case "provider_test_mapping":
      return readPaged((from, to) =>
        db
          .from("provider_test_mapping")
          .select(columns)
          .order("id")
          .range(from, to),
      );
    case "providers":
      return readPaged((from, to) =>
        db
          .from("provider_metadata")
          .select(columns)
          .order("provider_name")
          .order("id")
          .range(from, to),
      );
    case "scraper_alerts":
      return readPaged((from, to) =>
        db
          .from("scraper_alerts")
          .select(columns)
          .lte("created_at", startedAt)
          .order("created_at", { ascending: false })
          .order("id")
          .range(from, to),
      );
    case "qualified_clicks": {
      // The sweep rule needs the flag and every click on a page, so the flag
      // is read here and dropped before anything leaves the server.
      const { rows, capped } = await readPaged((from, to) =>
        db
          .from("affiliate_clicks")
          .select(
            "click_id,clicked_at,provider_id,test_id,source_page,placement,destination_host,traffic_flag",
          )
          .lte("clicked_at", startedAt)
          .order("clicked_at", { ascending: false })
          .order("click_id")
          .range(from, to),
      );
      const kept = qualifiedClicks(rows as unknown as ClickRow[]).map(
        ({ traffic_flag: _flag, ...row }) => ({
          ...row,
          source_page: pagePathOnly(row.source_page),
        }),
      );
      return { rows: kept, capped };
    }
  }
}

/** Counted in the database, for each AI tool that logs its replies. */
export async function readAiLeftOut(now = Date.now()): Promise<AiLeftOut[]> {
  const db = await admin();
  const since = new Date(now - LEFT_OUT_DAYS * 86_400_000).toISOString();
  return Promise.all(
    AI_TOOLS.map(async ({ name, job, count: texts, flags = [] }) => {
      if (job === null) return { name, figures: null };
      // success is true when the AI answered and its answer was used.
      const replies = () =>
        db
          .from("ai_operation_logs")
          .select("id", { count: "exact", head: true })
          .eq("job_type", job)
          .eq("success", true)
          .gte("created_at", since);
      const note = `metadata->${texts ?? flags[0]}`;
      const answers = await Promise.all([
        replies(),
        replies().not(note, "is", null),
        texts
          ? replies().filter(note, "gt", 0)
          : replies().or(
              flags.map((flag) => `metadata->>${flag}.eq.true`).join(","),
            ),
      ]);
      const [all, recorded, leftOut] = answers.map(({ count, error }) => {
        // A missing count is a failed read, not a nought.
        if (error || count === null)
          throw new Error("The database could not be read. Try again.");
        return count;
      });
      return { name, figures: { replies: all, recorded, leftOut } };
    }),
  );
}

function dedupe(rows: Row[]): Row[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const id = String(row["id"]);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

async function collect(queries: Reply[]): Promise<Row[]> {
  const results = await Promise.all(queries);
  // A search that could not look everywhere must not answer "no matches".
  if (results.some((result) => result.error))
    throw new Error("The database could not be read. Try again.");
  return dedupe(
    results.flatMap((result) => (result.data ?? []) as Row[]),
  ).slice(0, HITS);
}

const text = (value: unknown): string =>
  value === null || value === undefined ? "" : String(value);

/**
 * One search across the catalogue and the alert tables, by name or id.
 * Each column is its own query with a parameterised value: the search text
 * never goes into a filter string.
 */
export async function runAdminSearch(
  query: string,
): Promise<AdminSearchGroup[]> {
  const db = await admin();
  const like = `%${likeLiteral(query)}%`;
  const isId = UUID_PATTERN.test(query);
  const hit = (row: Row, title: string, detail: string): AdminSearchHit => ({
    id: text(row["id"]),
    title: title.slice(0, 200),
    detail: detail.slice(0, 300),
  });

  const [master, listings, providers, alerts, incidents] = await Promise.all([
    collect([
      db
        .from("tests_master")
        .select("id,test_name,category,is_active")
        .ilike("test_name", like)
        .limit(HITS),
      ...(isId
        ? [
            db
              .from("tests_master")
              .select("id,test_name,category,is_active")
              .eq("id", query)
              .limit(1),
          ]
        : []),
    ]),
    collect([
      db
        .from("provider_tests")
        .select("id,provider_id,provider_test_id,test_name,price")
        .eq("is_active", true)
        .ilike("test_name", like)
        .limit(HITS),
      db
        .from("provider_tests")
        .select("id,provider_id,provider_test_id,test_name,price")
        .eq("is_active", true)
        .eq("provider_test_id", query)
        .limit(HITS),
      ...(isId
        ? [
            db
              .from("provider_tests")
              .select("id,provider_id,provider_test_id,test_name,price")
              .eq("is_active", true)
              .eq("id", query)
              .limit(1),
          ]
        : []),
    ]),
    collect([
      db
        .from("provider_metadata")
        .select("id,provider_name,slug,is_active")
        .ilike("provider_name", like)
        .limit(HITS),
      db
        .from("provider_metadata")
        .select("id,provider_name,slug,is_active")
        .ilike("slug", like)
        .limit(HITS),
      ...(isId
        ? [
            db
              .from("provider_metadata")
              .select("id,provider_name,slug,is_active")
              .eq("id", query)
              .limit(1),
          ]
        : []),
    ]),
    collect([
      db
        .from("scraper_alerts")
        .select(
          "id,provider_id,alert_type,severity,message,acknowledged,created_at",
        )
        .ilike("message", like)
        .order("created_at", { ascending: false })
        .limit(HITS),
      db
        .from("scraper_alerts")
        .select(
          "id,provider_id,alert_type,severity,message,acknowledged,created_at",
        )
        .ilike("provider_id", like)
        .order("created_at", { ascending: false })
        .limit(HITS),
      ...(isId
        ? [
            db
              .from("scraper_alerts")
              .select(
                "id,provider_id,alert_type,severity,message,acknowledged,created_at",
              )
              .eq("id", query)
              .limit(1),
          ]
        : []),
    ]),
    collect([
      db
        .from("soc_incidents")
        .select("id,title,source,entity,severity,status,last_seen_at")
        .ilike("title", like)
        .order("last_seen_at", { ascending: false })
        .limit(HITS),
      db
        .from("soc_incidents")
        .select("id,title,source,entity,severity,status,last_seen_at")
        .ilike("entity", like)
        .order("last_seen_at", { ascending: false })
        .limit(HITS),
      ...(isId
        ? [
            db
              .from("soc_incidents")
              .select("id,title,source,entity,severity,status,last_seen_at")
              .eq("id", query)
              .limit(1),
          ]
        : []),
    ]),
  ]);

  return [
    {
      key: "tests_master",
      label: "Master tests",
      section: "test-dashboard",
      sectionLabel: "Test catalogue",
      hits: master.map((r) =>
        hit(
          r,
          text(r["test_name"]),
          `${text(r["category"])}${r["is_active"] === false ? ", inactive" : ""}`,
        ),
      ),
    },
    {
      key: "provider_tests",
      label: "Active provider tests",
      section: "test-dashboard",
      sectionLabel: "Test catalogue",
      hits: listings.map((r) =>
        hit(
          r,
          text(r["test_name"]),
          `${providerName(text(r["provider_id"]))}${r["price"] != null ? `, £${Number(r["price"]).toFixed(2)}` : ""}`,
        ),
      ),
    },
    {
      key: "providers",
      label: "Providers",
      section: "providers",
      sectionLabel: "Providers",
      hits: providers.map((r) =>
        hit(
          r,
          text(r["provider_name"]),
          `${text(r["slug"])}${r["is_active"] === false ? ", inactive" : ""}`,
        ),
      ),
    },
    {
      key: "scraper_alerts",
      label: "Scraper alerts",
      section: "scrapers",
      sectionLabel: "Price sync",
      hits: alerts.map((r) =>
        hit(
          r,
          text(r["message"]),
          `${alertSubject(text(r["provider_id"]))}, ${alertWords(text(r["alert_type"]))}, ${text(r["severity"])}, ${r["acknowledged"] ? "acknowledged" : "open"}`,
        ),
      ),
    },
    {
      key: "soc_incidents",
      label: "Security incidents",
      section: "soc-watch",
      sectionLabel: "SOC Watch",
      hits: incidents.map((r) =>
        hit(
          r,
          text(r["title"]),
          `${text(r["source"]).replace(/-/g, " ")}, ${text(r["severity"])}, ${text(r["status"])}`,
        ),
      ),
    },
  ];
}
