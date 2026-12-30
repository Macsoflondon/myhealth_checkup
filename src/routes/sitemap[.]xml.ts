import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { readAllTests } from "@/lib/seo/sitemap";
import { createSitemapResponder } from "@/lib/server/sitemap-response";
import { publicCatalogueRead } from "@/services/public-catalogue-memo";

const respond = createSitemapResponder(() =>
  publicCatalogueRead(
    "sitemap-tests",
    () =>
      readAllTests(async (from, to) => {
        const { data, error } = await supabase
          .from("unified_provider_tests")
          .select("id,provider_id")
          .order("id")
          .range(from, to);
        if (error) throw error;
        return data;
      }),
    { shared: true },
  ),
);

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: ({ request }) => respond(request),
      HEAD: ({ request }) => respond(request),
    },
  },
});
