import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { BlogArticle } from "@/types/blog.types";
import { readListedArticles } from "./listed-articles";

/**
 * Public read of aggregated provider blog posts. Uses the publishable key so
 * it is safe to call during SSR/prerender of the public /blog route.
 */
export const getAggregatedBlogArticles = createServerFn({
  method: "GET",
}).handler(async (): Promise<BlogArticle[]> => {
  const url = process.env["SUPABASE_URL"];
  const key =
    process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["SUPABASE_ANON_KEY"];
  // An empty list would read as "no articles" and be kept for half an hour.
  if (!url || !key) throw new Error("The articles cannot be read: not set up");

  const supabasePublic = createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (
          key.startsWith("sb_") &&
          headers.get("Authorization") === `Bearer ${key}`
        ) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });

  return readListedArticles(supabasePublic);
});
