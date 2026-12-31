import React, { useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Clock, Sparkles } from "lucide-react";
import { recorded } from "@/api/supabase/auditTrail.api";
import { edgeInvoke } from "@/lib/edgeInvoke";
import {
  describePopularRefresh,
  type PopularRefreshResponse,
} from "@/lib/admin/popular-refresh";
import { errorText } from "@/lib/admin/read-error";
import { useToast } from "@/hooks/use-toast";
import { LeakedPasswordProtectionStatus } from "@/components/admin/LeakedPasswordProtectionStatus";
import { ScraperAlertsPanel } from "@/components/admin/ScraperAlertsPanel";
import { NormalizeCategoriesCard } from "@/components/admin/NormalizeCategoriesCard";
import { CategoryVerificationPanel } from "@/components/admin/CategoryVerificationPanel";
import { SectionMappingAuditPanel } from "@/components/admin/SectionMappingAuditPanel";
import { ConfirmButton } from "@/components/control/confirm-button";
import { LinkChecks } from "@/components/control/link-checks";
import { PriceSyncPanel } from "@/components/control/PriceSyncPanel";
import { PromotionRuns } from "@/components/control/promotion-runs";

const AdminScraperDashboardPage: React.FC = () => {
  const { toast } = useToast();
  const [isRefreshingPopular, setIsRefreshingPopular] = useState(false);
  const [popularResult, setPopularResult] = useState<string | null>(null);

  const refreshPopularTests = async () => {
    setIsRefreshingPopular(true);
    setPopularResult(null);
    try {
      const data = await recorded(
        "popular_tests_refreshed",
        "Medichecks, Goodbody Clinic and Lola Health",
        () => edgeInvoke<PopularRefreshResponse>("scrape-popular-tests", {}),
      );
      const summary = describePopularRefresh(data);
      setPopularResult(summary);
      toast({ title: "Popular tests refreshed", description: summary });
    } catch (error) {
      const msg = errorText(error);
      setPopularResult(`Failed: ${msg}`);
      toast({
        title: "Refresh failed",
        description: msg,
        variant: "destructive",
      });
    } finally {
      setIsRefreshingPopular(false);
    }
  };

  return (
    <div className="space-y-6">
      <PriceSyncPanel />

      <Alert>
        <Clock className="h-4 w-4" />
        <AlertDescription>
          <strong>Scheduled sync:</strong> every provider syncs automatically
          every 6 hours, and a daily health check raises an alert when a
          provider drops below its expected test count.
        </AlertDescription>
      </Alert>

      <LeakedPasswordProtectionStatus />

      <ScraperAlertsPanel />

      <NormalizeCategoriesCard />

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" />
                Refresh popular tests
              </CardTitle>
              <CardDescription>
                Reads the best-seller list on the Medichecks, Goodbody and Lola
                sites and updates the Most popular labels. It changes no prices,
                links, pictures or descriptions. The other providers publish no
                list, so their tests carry no label.
              </CardDescription>
            </div>
            <ConfirmButton
              icon={<Sparkles aria-hidden />}
              pending={isRefreshingPopular}
              title="Refresh the Most popular labels?"
              description="This reads three providers' best-seller lists and changes which tests carry the Most popular label on the live site. It changes no prices."
              confirmLabel="Refresh labels"
              onConfirm={() => void refreshPopularTests()}
            >
              Refresh popular tests
            </ConfirmButton>
          </div>
        </CardHeader>
        {popularResult && (
          <CardContent className="pt-0">
            <Alert>
              <AlertDescription className="text-sm">
                {popularResult}
              </AlertDescription>
            </Alert>
          </CardContent>
        )}
      </Card>

      <LinkChecks />

      <PromotionRuns />

      <SectionMappingAuditPanel />

      <CategoryVerificationPanel />
    </div>
  );
};

export default AdminScraperDashboardPage;
