import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { BlogArticle } from "@/types/blog.types";
import { decodeEntities } from "./decode-entities";

/**
 * The daily run stamps every article its provider still lists, in its sitemap
 * or its feed. One that has not been listed for this many days has been taken
 * down, and its link may be dead. It stays stored and comes
 * back when it is listed again.
 */
export const LISTED_WITHIN_DAYS = 7;

/**
 * The provider articles the site shows, newest first. A failed read throws:
 * an empty list would read as "no articles" and be kept for half an hour.
 */
export async function readListedArticles(
  db: SupabaseClient<Database>,
  now = Date.now(),
): Promise<BlogArticle[]> {
  const since = new Date(now - LISTED_WITHIN_DAYS * 86_400_000).toISOString();
  const { data, error } = await db
    .from("provider_blog_posts")
    .select(
      "title, excerpt, url, image_url, provider_name, category, published_at, last_seen_at",
    )
    .gte("last_seen_at", since)
    .order("published_at", { ascending: false })
    // The most one answer holds. About 560 are listed (31/12/2026).
    .limit(1000);

  if (error) throw error;

  return (data ?? []).map((row) => ({
    title: decodeEntities(row.title),
    excerpt: decodeEntities(row.excerpt),
    url: row.url,
    image: row.image_url ?? "",
    provider: row.provider_name,
    category: row.category,
    date: row.published_at,
    checkedAt: row.last_seen_at,
  }));
}
