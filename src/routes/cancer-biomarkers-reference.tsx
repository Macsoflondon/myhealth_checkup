import { createFileRoute } from "@tanstack/react-router";
import { buildRouteHead } from "@/lib/seo/route-head";
import CancerBiomarkersReferencePage from "@/pages/CancerBiomarkersReferencePage";

export const Route = createFileRoute("/cancer-biomarkers-reference")({
  head: () =>
    buildRouteHead({
      title: "Cancer biomarkers reference guide",
      description:
        "A plain-English reference to tumour markers and screening biomarkers used in private cancer screening in the UK.",
      path: "/cancer-biomarkers-reference",
    }),
  component: CancerBiomarkersReferencePage,
});
