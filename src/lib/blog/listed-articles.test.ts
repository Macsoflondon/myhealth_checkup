import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import { readListedArticles } from "./listed-articles";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const DAY = 86_400_000;
const post = (title: string, daysAgo: number) => ({
  title,
  excerpt: "Tom &amp; Jerry",
  url: `https://example.test/${title}`,
  image_url: null,
  provider_name: "Lola Health",
  category: "Wellness",
  published_at: "2026-04-06",
  last_seen_at: new Date(NOW - daysAgo * DAY).toISOString(),
});

/** Answers as the database does, applying the filter the reader sends. */
const database = (rows: ReturnType<typeof post>[], status = 200) =>
  createClient<Database>("https://database.test", "key", {
    auth: { persistSession: false },
    global: {
      fetch: async (input) => {
        const asked = new URL(String(input)).searchParams.get("last_seen_at");
        const since = asked?.startsWith("gte.") ? asked.slice(4) : "";
        return Response.json(
          rows.filter((row) => row.last_seen_at >= since),
          { status },
        );
      },
    },
  });

describe("provider articles the site shows", () => {
  it("leaves out an article its provider has not listed for a week", async () => {
    const shown = await readListedArticles(
      database([
        post("today", 0),
        post("six-days", 6),
        post("eight-days", 8),
        post("mri-scan-in-york", 34),
      ]),
      NOW,
    );
    expect(shown.map((article) => article.title)).toEqual([
      "today",
      "six-days",
    ]);
    expect(shown[0]).toMatchObject({ excerpt: "Tom & Jerry", image: "" });
  });

  it("shows nothing when there is nothing, and fails when the read fails", async () => {
    expect(await readListedArticles(database([]), NOW)).toEqual([]);
    await expect(
      readListedArticles(database([post("a", 0)], 400), NOW),
    ).rejects.toBeTruthy();
  });
});
