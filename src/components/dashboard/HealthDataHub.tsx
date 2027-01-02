import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "@/lib/router-compat";
import {
  Activity,
  FileText,
  TrendingUp,
  Upload,
  Sparkles,
  ArrowRight,
  Heart,
  User,
  Package,
  Clock,
  PoundSterling,
  GripVertical,
  Building2,
  ExternalLink,
  Loader2,
  Trash2,
  Search,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { TestResultUploader } from "./TestResultUploader";
import { TestResultsTimeline } from "./TestResultsTimeline";
import { HealthScoreCard } from "./HealthScoreCard";
import { StoredBiomarkerAnalysis } from "./StoredBiomarkerAnalysis";
import ProfileSettings from "./ProfileSettings";
import PageHeading from "@/components/ui/page-heading";
import { useDashboardData } from "@/hooks/queries/useDashboardData";
import { useDraggable } from "@/hooks";
import { cn } from "@/lib/utils";
import { ProviderLogo } from "@/components/providers/ProviderLogo";
import { PERSONAL_HEALTH_RECORDS_ENABLED } from "@/lib/personal-health-records";
import { StageOneHealthRecords } from "./StageOneHealthRecords";
import { ReadFailed } from "@/components/common/ReadFailed";
import { categoryLabel } from "@/lib/category-label";
import { isWebAddress } from "@/lib/web-address";
import { getTestDetailUrl } from "@/utils/providerRoutes";
import type { SavedTestNow } from "@/lib/saved-tests";
import { SOLD_OUT_LABEL } from "@/lib/stock";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";

/**
 * The price the listing gives now, or words that say why there is none. Never
 * the price kept with the saved test, which is the price of the day it was
 * saved.
 */
const SavedTestPrice = ({
  now,
  failed,
  settled,
  soldOut,
}: {
  now: SavedTestNow | undefined;
  failed: boolean;
  /** True once the listing read covers this test. */
  settled: boolean;
  soldOut: boolean;
}) =>
  now ? (
    <div className="flex flex-wrap items-baseline gap-x-1.5">
      <span className="font-semibold text-brand-navy">{now.headline.text}</span>
      <span className="text-xs">{now.headline.shortLabel}</span>
      {soldOut && (
        <span className="w-full text-xs font-semibold">{SOLD_OUT_LABEL}</span>
      )}
    </div>
  ) : (
    <span>
      {failed
        ? "Price not loaded"
        : settled
          ? "No longer listed"
          : "Checking price"}
    </span>
  );

export const HealthDataHub = () => {
  const { isSoldOut } = useSoldOutTests();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState(() => {
    const requestedTab = searchParams.get("tab") || "overview";
    return !PERSONAL_HEALTH_RECORDS_ENABLED &&
      ["results", "upload"].includes(requestedTab)
      ? "overview"
      : requestedTab;
  });
  const [refreshKey, setRefreshKey] = useState(0);

  const {
    favorites,
    orders,
    savedProviders,
    savedTestsNow,
    savedTestsNowFailed,
    savedTestsNowSettled,
    isFavoritesLoading,
    isOrdersLoading,
    isSavedProvidersLoading,
    favoritesFailed,
    ordersFailed,
    savedProvidersFailed,
    isFavoritesFetching,
    isOrdersFetching,
    isSavedProvidersFetching,
    retryFavorites,
    retryOrders,
    retrySavedProviders,
    removeFavorite,
    removeSavedProvider,
    reorderFavorites,
    reorderOrders,
  } = useDashboardData();

  const favoriteDrag = useDraggable({
    items: favorites,
    onReorder: reorderFavorites,
  });

  const orderDrag = useDraggable({
    items: orders,
    onReorder: reorderOrders,
  });

  const handleUploadComplete = () => {
    setRefreshKey((prev) => prev + 1);
    setActiveTab("results");
  };

  return (
    <div className="space-y-6">
      <div className="text-left">
        <PageHeading title="Health" accent="Dashboard" centered={false} />
        <p className="text-muted-foreground mt-2">
          {PERSONAL_HEALTH_RECORDS_ENABLED
            ? "Your test results, saved tests, providers, orders and profile in one place"
            : "Your saved tests, providers, orders and profile in one place"}
        </p>
      </div>

      {PERSONAL_HEALTH_RECORDS_ENABLED && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="p-6 border-2">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-brand-pink/10 rounded-full flex items-center justify-center">
                <Activity className="w-6 h-6 text-brand-pink" />
              </div>
              <div>
                <p className="text-2xl font-bold text-brand-navy">--</p>
                <p className="text-sm text-muted-foreground">Health Score</p>
              </div>
            </div>
          </Card>

          <Card className="p-6 border-2">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-brand-turquoise/10 rounded-full flex items-center justify-center">
                <FileText className="w-6 h-6 text-brand-turquoise" />
              </div>
              <div>
                <p
                  className="text-2xl font-bold text-brand-navy"
                  key={refreshKey}
                >
                  0
                </p>
                <p className="text-sm text-muted-foreground">Test results</p>
              </div>
            </div>
          </Card>

          <Card className="p-6 border-2">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-brand-navy/10 rounded-full flex items-center justify-center">
                <TrendingUp className="w-6 h-6 text-brand-navy" />
              </div>
              <div>
                <p className="text-2xl font-bold text-brand-navy">--</p>
                <p className="text-sm text-muted-foreground">
                  Biomarkers Tracked
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="space-y-6"
      >
        <TabsList className="w-full h-auto flex flex-wrap gap-1 justify-start">
          <TabsTrigger value="overview" className="flex items-center gap-2">
            <Activity className="h-4 w-4" />
            Overview
          </TabsTrigger>
          {PERSONAL_HEALTH_RECORDS_ENABLED && (
            <>
              <TabsTrigger value="results" className="flex items-center gap-2">
                <FileText className="h-4 w-4" />
                Test results
              </TabsTrigger>
              <TabsTrigger value="upload" className="flex items-center gap-2">
                <Upload className="h-4 w-4" />
                Upload
              </TabsTrigger>
            </>
          )}
          <TabsTrigger value="favorites" className="flex items-center gap-2">
            <Heart className="h-4 w-4" />
            Saved Tests
          </TabsTrigger>
          <TabsTrigger value="providers" className="flex items-center gap-2">
            <Building2 className="h-4 w-4" />
            Saved providers
          </TabsTrigger>
          <TabsTrigger value="orders" className="flex items-center gap-2">
            <Package className="h-4 w-4" />
            Orders
          </TabsTrigger>
          <TabsTrigger value="profile" className="flex items-center gap-2">
            <User className="h-4 w-4" />
            Profile
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          {!PERSONAL_HEALTH_RECORDS_ENABLED && <StageOneHealthRecords />}
          {PERSONAL_HEALTH_RECORDS_ENABLED && (
            <Card className="p-6 border-2 border-brand-pink/30 bg-gradient-to-br from-brand-pink/5 to-transparent">
              <div className="flex flex-col md:flex-row md:items-center gap-6">
                <div className="flex-shrink-0">
                  <div className="w-16 h-16 bg-brand-pink/10 rounded-2xl flex items-center justify-center">
                    <Sparkles className="w-8 h-8 text-brand-pink" />
                  </div>
                </div>
                <div className="flex-1">
                  <h3 className="type-card-title text-brand-navy mb-2">
                    AI blood test analysis
                  </h3>
                  <p className="text-muted-foreground mb-4">
                    Read an AI explanation of what each biomarker in your blood
                    test measures.
                  </p>
                  <Button
                    asChild
                    className="bg-brand-pink hover:bg-brand-pink/90"
                  >
                    <Link to="/blood-test-analysis">
                      Analyse Your Results
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Link>
                  </Button>
                </div>
              </div>
            </Card>
          )}

          <Card className="p-6 border-2 border-brand-turquoise/30 bg-gradient-to-br from-brand-turquoise/5 to-transparent">
            <div className="flex flex-col md:flex-row md:items-center gap-6">
              <div className="flex-shrink-0">
                <div className="w-16 h-16 bg-brand-turquoise/10 rounded-2xl flex items-center justify-center">
                  <Search className="w-8 h-8 text-brand-turquoise" />
                </div>
              </div>
              <div className="flex-1">
                <h3 className="type-card-title text-brand-navy mb-2">
                  Hidden gap detector
                </h3>
                <p className="text-muted-foreground mb-4">
                  See which free checks the NHS offers at your age, and which
                  areas a usual health check often leaves out.
                </p>
                <Button
                  asChild
                  className="bg-brand-turquoise hover:bg-brand-turquoise/90"
                >
                  <Link to="/hidden-gap-detector">
                    Show my gaps
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          </Card>

          {PERSONAL_HEALTH_RECORDS_ENABLED && (
            <>
              <HealthScoreCard />
              <StoredBiomarkerAnalysis />
            </>
          )}

          {PERSONAL_HEALTH_RECORDS_ENABLED && (
            <Card className="p-6 border-2">
              <h3 className="type-card-title mb-4 text-brand-navy">
                Getting started
              </h3>
              <div className="space-y-4">
                <div className="flex items-start gap-4 p-4 bg-muted/50 rounded-lg">
                  <div className="w-8 h-8 bg-brand-pink rounded-full flex items-center justify-center text-white font-semibold flex-shrink-0">
                    1
                  </div>
                  <div>
                    <h4 className="font-semibold mb-1 text-brand-navy">
                      Upload your test results
                    </h4>
                    <p className="text-sm text-muted-foreground">
                      Start by uploading previous blood test results or health
                      reports. We accept PDFs and images.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-4 p-4 bg-muted/50 rounded-lg">
                  <div className="w-8 h-8 bg-brand-turquoise rounded-full flex items-center justify-center text-brand-navy font-semibold flex-shrink-0">
                    2
                  </div>
                  <div>
                    <h4 className="font-semibold mb-1 text-brand-navy">
                      Track your biomarkers
                    </h4>
                    <p className="text-sm text-muted-foreground">
                      View trends for key health markers like cholesterol,
                      vitamin D, and thyroid function over time.
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-4 p-4 bg-muted/50 rounded-lg">
                  <div className="w-8 h-8 bg-brand-navy rounded-full flex items-center justify-center text-white font-semibold flex-shrink-0">
                    3
                  </div>
                  <div>
                    <h4 className="font-semibold mb-1 text-brand-navy">
                      Read an AI explanation
                    </h4>
                    <p className="text-sm text-muted-foreground">
                      Our analysis tool explains what each biomarker in your
                      results measures.
                    </p>
                  </div>
                </div>
              </div>
            </Card>
          )}
        </TabsContent>

        {PERSONAL_HEALTH_RECORDS_ENABLED && (
          <>
            <TabsContent value="results" key={refreshKey}>
              <TestResultsTimeline />
            </TabsContent>

            <TabsContent value="upload">
              <TestResultUploader onUploadComplete={handleUploadComplete} />
            </TabsContent>
          </>
        )}

        <TabsContent value="favorites">
          <h2 className="type-section-title mb-3 sm:mb-4">
            Saved tests & services
          </h2>
          {isFavoritesLoading ? (
            <div className="flex justify-center p-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : favoritesFailed ? (
            <ReadFailed
              message="We could not load your saved tests just now."
              busy={isFavoritesFetching}
              onRetry={retryFavorites}
            />
          ) : favorites.length === 0 ? (
            <Card>
              <CardContent className="pt-6 text-center">
                <p>You haven't saved any tests yet.</p>
                <Button className="mt-4" onClick={() => navigate("/compare")}>
                  Browse tests
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {favorites.map((favorite, index) => (
                <Card
                  key={favorite.id}
                  draggable
                  data-index={index}
                  onDragStart={(e) =>
                    favoriteDrag.onDragStart(e, { id: favorite.id, index })
                  }
                  onDragEnd={favoriteDrag.onDragEnd}
                  onDragOver={favoriteDrag.onDragOver}
                  onDrop={(e) => favoriteDrag.onDrop(e, index)}
                  className={cn(
                    "draggable-element",
                    favoriteDrag.draggedOverIndex === index && "drag-over",
                  )}
                >
                  <CardHeader className="pb-2 p-4 sm:p-6">
                    <CardTitle className="flex justify-between items-start gap-2">
                      <div className="flex items-center gap-2 flex-1">
                        <GripVertical className="drag-handle h-4 w-4 shrink-0" />
                        <span className="text-base sm:text-lg">
                          {favorite.name}
                        </span>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${favorite.name} from saved tests`}
                        onClick={() => removeFavorite(favorite)}
                        className="shrink-0 hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </CardTitle>
                    <CardDescription className="text-xs sm:text-sm">
                      {favorite.provider}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-6 pt-0">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
                        <SavedTestPrice
                          now={savedTestsNow?.get(favorite.test_id)}
                          failed={savedTestsNowFailed}
                          settled={savedTestsNowSettled}
                          soldOut={isSoldOut(favorite.test_id)}
                        />
                        {categoryLabel(favorite.category) && (
                          <div className="px-2 py-1 bg-muted rounded text-xs">
                            {categoryLabel(favorite.category)}
                          </div>
                        )}
                      </div>
                      {savedTestsNow?.get(favorite.test_id) && (
                        <Button
                          size="sm"
                          asChild
                          className="shrink-0 text-xs sm:text-sm"
                        >
                          <Link
                            to={getTestDetailUrl(
                              savedTestsNow.get(favorite.test_id)!.providerId,
                              favorite.test_id,
                            )}
                          >
                            View details
                          </Link>
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="providers">
          <h2 className="type-section-title mb-3 sm:mb-4">Saved providers</h2>
          {isSavedProvidersLoading ? (
            <div className="flex justify-center p-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : savedProvidersFailed ? (
            <ReadFailed
              message="We could not load your saved providers just now."
              busy={isSavedProvidersFetching}
              onRetry={retrySavedProviders}
            />
          ) : savedProviders.length === 0 ? (
            <Card>
              <CardContent className="pt-6 text-center">
                <p>You haven't saved any providers yet.</p>
                <Button
                  className="mt-4"
                  onClick={() => navigate("/trusted-providers")}
                >
                  Browse Providers
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {savedProviders.map((provider) => (
                <Card
                  key={provider.id}
                  className="transition-all duration-200 hover:shadow-md"
                >
                  <CardHeader className="pb-2 p-4 sm:p-6">
                    <CardTitle className="flex justify-between items-start gap-2">
                      <div className="flex items-center gap-3 flex-1">
                        <div className="w-10 h-10 bg-muted/50 rounded-lg flex items-center justify-center flex-shrink-0 overflow-hidden p-1.5">
                          <ProviderLogo
                            provider={provider.provider_name}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <span className="text-base sm:text-lg">
                          {provider.provider_name}
                        </span>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove ${provider.provider_name} from saved providers`}
                        onClick={() =>
                          removeSavedProvider(provider.provider_id)
                        }
                        className="shrink-0 hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </CardTitle>
                    <CardDescription className="text-xs sm:text-sm flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      Saved{" "}
                      {new Date(provider.created_at).toLocaleDateString(
                        "en-GB",
                        { day: "numeric", month: "short", year: "numeric" },
                      )}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-6 pt-0">
                    <div className="flex items-center justify-between gap-2">
                      <Button size="sm" asChild className="text-xs sm:text-sm">
                        <Link
                          to={`/provider/${provider.provider_id.toLowerCase()}`}
                        >
                          View profile
                        </Link>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          navigate(
                            `/compare?provider=${provider.provider_id.toLowerCase()}`,
                          )
                        }
                        className="text-xs sm:text-sm"
                      >
                        Browse tests
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="orders">
          <h2 className="type-section-title mb-3 sm:mb-4">
            {PERSONAL_HEALTH_RECORDS_ENABLED
              ? "My orders & results"
              : "My orders"}
          </h2>
          {isOrdersLoading ? (
            <div className="flex justify-center p-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : ordersFailed ? (
            <ReadFailed
              message="We could not load your orders just now."
              busy={isOrdersFetching}
              onRetry={retryOrders}
            />
          ) : orders.length === 0 ? (
            <Card>
              <CardContent className="pt-6 text-center">
                <p>You haven't placed any orders yet.</p>
                <Button className="mt-4" onClick={() => navigate("/compare")}>
                  Browse tests
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3 sm:space-y-4">
              {orders.map((order, index) => (
                <Card
                  key={order.id}
                  draggable
                  data-index={index}
                  onDragStart={(e) =>
                    orderDrag.onDragStart(e, { id: order.id, index })
                  }
                  onDragEnd={orderDrag.onDragEnd}
                  onDragOver={orderDrag.onDragOver}
                  onDrop={(e) => orderDrag.onDrop(e, index)}
                  className={cn(
                    "draggable-element",
                    orderDrag.draggedOverIndex === index && "drag-over",
                  )}
                >
                  <CardHeader className="p-4 sm:p-6">
                    <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3">
                      <div className="flex-1">
                        <div className="flex items-center gap-2 mb-2">
                          <GripVertical className="drag-handle h-4 w-4 shrink-0" />
                          <CardTitle className="text-base sm:text-lg">
                            {order.name}
                          </CardTitle>
                        </div>
                        <CardDescription className="text-xs sm:text-sm">
                          Order #{order.id.slice(0, 8)} · {order.provider}
                        </CardDescription>
                      </div>
                      <div className="flex sm:flex-col items-start gap-2 sm:text-right">
                        <span
                          className={cn(
                            "inline-block px-2.5 sm:px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap",
                            order.status === "completed" &&
                              "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200",
                            order.status === "pending" &&
                              "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200",
                            order.status === "cancelled" &&
                              "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200",
                            !["completed", "pending", "cancelled"].includes(
                              order.status,
                            ) && "bg-primary text-primary-foreground",
                          )}
                        >
                          {order.status.charAt(0).toUpperCase() +
                            order.status.slice(1)}
                        </span>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="p-4 sm:p-6 pt-0">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                      <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          <span>
                            {new Date(order.order_date).toLocaleDateString(
                              "en-GB",
                              {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              },
                            )}
                          </span>
                        </div>
                        {order.price && (
                          <div className="flex items-center gap-1">
                            <PoundSterling className="h-3 w-3" />
                            <span>{order.price}</span>
                          </div>
                        )}
                      </div>
                      {isWebAddress(order.result_url) && (
                        <Button
                          asChild
                          className="flex items-center gap-2 text-xs sm:text-sm w-full sm:w-auto"
                        >
                          <a
                            href={order.result_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <ExternalLink
                              aria-hidden="true"
                              className="h-3 w-3 sm:h-4 sm:w-4"
                            />
                            View results
                            <span className="sr-only">
                              {" "}
                              (opens in a new tab)
                            </span>
                          </a>
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="profile">
          <ProfileSettings />
        </TabsContent>
      </Tabs>
    </div>
  );
};
