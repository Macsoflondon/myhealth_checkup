import { useState, useEffect } from "react";
import type { User } from "@supabase/supabase-js";
import { Helmet } from "react-helmet-async";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import {
  BiomarkerInputForm,
  BiomarkerEntry,
} from "@/components/analysis/BiomarkerInputForm";
import {
  BiomarkerAnalysisResult,
  AnalysisResult,
} from "@/components/analysis/BiomarkerAnalysisResult";
import { BiomarkerTrendChart } from "@/components/analysis/BiomarkerTrendChart";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { invokeAiTool } from "@/lib/ai/invoke-ai-tool";
import { supabase } from "@/integrations/supabase/client";
import { Link } from "@/lib/router-compat";
import { useToast } from "@/hooks/use-toast";
import { PERSONAL_HEALTH_RECORDS_ENABLED } from "@/lib/personal-health-records";
import {
  FlaskConical,
  History,
  AlertTriangle,
  Sparkles,
  TrendingUp,
} from "lucide-react";

interface HistoricalQuery {
  id: string;
  query_text: string;
  ai_response: AnalysisResult;
  created_at: string;
}

export default function BloodTestAnalysisPage() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [previousQueries, setPreviousQueries] = useState<HistoricalQuery[]>([]);
  const [activeTab, setActiveTab] = useState("input");
  const { toast } = useToast();

  useEffect(() => {
    const checkAuth = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setUser(user);

      if (PERSONAL_HEALTH_RECORDS_ENABLED && user) {
        loadPreviousQueries();
      }
    };

    checkAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_, session) => {
      setUser(session?.user || null);
      if (PERSONAL_HEALTH_RECORDS_ENABLED && session?.user) {
        loadPreviousQueries();
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const loadPreviousQueries = async () => {
    if (!PERSONAL_HEALTH_RECORDS_ENABLED) return;
    const { data, error } = await supabase
      .from("health_queries")
      .select("*")
      .ilike("query_text", "Blood test analysis:%")
      .order("created_at", { ascending: false })
      .limit(10);

    if (!error && data) {
      // Type assertion to handle the ai_response JSON field
      const typedQueries = data.map((q) => ({
        ...q,
        ai_response: q.ai_response as unknown as AnalysisResult,
      }));
      setPreviousQueries(typedQueries);
    }
  };

  const handleSubmit = async (
    readings: BiomarkerEntry[],
    gender?: "male" | "female",
    age?: number,
  ) => {
    if (!user) {
      toast({
        title: "This tool needs a member account",
        description: "Member accounts are not open yet.",
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const { data, error: invokeError } = await invokeAiTool<
        AnalysisResult & { error?: string }
      >("blood-test-analysis", {
        body: { readings, gender, age },
      });

      if (invokeError) {
        throw new Error(invokeError.message);
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      setAnalysisResult(data);
      setActiveTab("results");
      if (PERSONAL_HEALTH_RECORDS_ENABLED) loadPreviousQueries();

      toast({
        title: "Analysis complete",
        description: "Your blood test results have been analysed.",
      });
    } catch (err) {
      console.error("Analysis error:", err);
      const message = err instanceof Error ? err.message : "Analysis failed";
      setError(message);
      toast({
        title: "Analysis failed",
        description: message,
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const loadPreviousAnalysis = (query: HistoricalQuery) => {
    setAnalysisResult(query.ai_response);
    setActiveTab("results");
  };

  return (
    <>
      <Helmet></Helmet>

      <Header />

      <main className="min-h-screen bg-background">
        {/* Hero Section */}
        <section className="bg-gradient-to-br from-primary/10 via-background to-secondary/10 py-12 sm:py-16">
          <div className="container mx-auto px-4 text-center">
            <div className="inline-flex items-center gap-2 bg-primary/10 text-primary px-4 py-2 rounded-full mb-6">
              <Sparkles className="h-4 w-4" />
              <span className="text-sm font-medium">AI analysis</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold text-foreground mb-4">
              Understand your blood test results
            </h1>
            <p className="text-lg text-muted-foreground max-w-2xl mx-auto mb-8">
              {user
                ? "Enter your biomarker readings and read an AI explanation of what each one measures. We send the names and units, with your age and gender if you give them, to an AI service (Gemini, made by Google) through Lovable. We do not send it your values, and we do not save them to your account."
                : "This tool explains what each biomarker in a blood test measures."}
            </p>

            {/* Medical Disclaimer Banner */}
            <Alert className="max-w-3xl mx-auto border-amber-500 bg-amber-50 dark:bg-amber-950/20">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <AlertDescription className="text-amber-700 dark:text-amber-300 text-sm">
                This tool provides educational information only and is not a
                substitute for professional medical advice. Always consult your
                GP or healthcare provider for interpretation of test results.
              </AlertDescription>
            </Alert>
          </div>
        </section>

        {/* Main Content */}
        <section className="py-12">
          <div className="container mx-auto px-4">
            {!user ? (
              <Card className="max-w-xl mx-auto">
                <CardHeader className="text-center">
                  <CardTitle>Member accounts are not open yet</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6 text-center">
                  <p className="text-muted-foreground">
                    The analysis needs a member account. Without one, you can
                    look up what a biomarker measures and compare tests.
                  </p>
                  <div className="flex flex-wrap justify-center gap-3">
                    <Button asChild>
                      <Link to="/biomarker-database">Look up a biomarker</Link>
                    </Button>
                    <Button variant="outline" asChild>
                      <Link to="/compare">Compare tests</Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div className="max-w-4xl mx-auto">
                <Tabs value={activeTab} onValueChange={setActiveTab}>
                  <TabsList
                    className={`grid w-full ${PERSONAL_HEALTH_RECORDS_ENABLED ? "grid-cols-3" : "grid-cols-2"} mb-8`}
                  >
                    <TabsTrigger
                      value="input"
                      className="flex items-center gap-2"
                    >
                      <FlaskConical className="h-4 w-4" />
                      Enter Results
                    </TabsTrigger>
                    <TabsTrigger
                      value="results"
                      className="flex items-center gap-2"
                      disabled={!analysisResult}
                    >
                      <Sparkles className="h-4 w-4" />
                      Analysis
                    </TabsTrigger>
                    {PERSONAL_HEALTH_RECORDS_ENABLED && (
                      <TabsTrigger
                        value="history"
                        className="flex items-center gap-2"
                      >
                        <History className="h-4 w-4" />
                        History
                      </TabsTrigger>
                    )}
                  </TabsList>

                  {/* Input Tab */}
                  <TabsContent value="input" className="space-y-6">
                    {error && (
                      <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertDescription>{error}</AlertDescription>
                      </Alert>
                    )}

                    <BiomarkerInputForm
                      onSubmit={handleSubmit}
                      isLoading={isLoading}
                    />
                  </TabsContent>

                  {/* Results Tab */}
                  <TabsContent value="results" className="space-y-6">
                    {analysisResult ? (
                      <>
                        <BiomarkerAnalysisResult result={analysisResult} />

                        {/* Trend Charts for biomarkers with history */}
                        {PERSONAL_HEALTH_RECORDS_ENABLED &&
                          analysisResult.biomarkerAnalysis.some(
                            (b) =>
                              b.previousValues && b.previousValues.length > 1,
                          ) && (
                            <Card>
                              <CardHeader>
                                <CardTitle className="flex items-center gap-2">
                                  <TrendingUp className="h-5 w-5 text-primary" />
                                  Your Biomarker Trends
                                </CardTitle>
                              </CardHeader>
                              <CardContent className="grid gap-4 md:grid-cols-2">
                                {analysisResult.biomarkerAnalysis
                                  .filter(
                                    (b) =>
                                      b.previousValues &&
                                      b.previousValues.length > 1,
                                  )
                                  .slice(0, 4)
                                  .map((biomarker, index) => (
                                    <BiomarkerTrendChart
                                      key={index}
                                      biomarkerName={biomarker.name}
                                      data={biomarker.previousValues || []}
                                      unit={biomarker.unit}
                                      currentValue={biomarker.value}
                                    />
                                  ))}
                              </CardContent>
                            </Card>
                          )}

                        <div className="flex justify-center">
                          <Button
                            variant="outline"
                            onClick={() => setActiveTab("input")}
                          >
                            Analyse More Results
                          </Button>
                        </div>
                      </>
                    ) : (
                      <Card>
                        <CardContent className="text-center py-12">
                          <p className="text-muted-foreground">
                            No analysis results yet. Enter your biomarker
                            readings to get started.
                          </p>
                          <Button
                            className="mt-4"
                            onClick={() => setActiveTab("input")}
                          >
                            Enter Results
                          </Button>
                        </CardContent>
                      </Card>
                    )}
                  </TabsContent>

                  {/* History Tab */}
                  {PERSONAL_HEALTH_RECORDS_ENABLED && (
                    <TabsContent value="history">
                      <Card>
                        <CardHeader>
                          <CardTitle className="flex items-center gap-2">
                            <History className="h-5 w-5 text-primary" />
                            Previous Analyses
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          {previousQueries.length === 0 ? (
                            <p className="text-muted-foreground text-center py-8">
                              No previous analyses found. Your analysis history
                              will appear here.
                            </p>
                          ) : (
                            <div className="space-y-3">
                              {previousQueries.map((query) => (
                                <button
                                  key={query.id}
                                  onClick={() => loadPreviousAnalysis(query)}
                                  className="w-full text-left p-4 rounded-lg border hover:bg-accent transition-colors"
                                >
                                  <div className="flex justify-between items-start">
                                    <div>
                                      <p className="font-medium text-sm">
                                        {query.ai_response?.biomarkerAnalysis
                                          ?.length || 0}{" "}
                                        biomarkers analysed
                                      </p>
                                      <p className="text-xs text-muted-foreground mt-1">
                                        {new Date(
                                          query.created_at,
                                        ).toLocaleDateString("en-GB", {
                                          day: "numeric",
                                          month: "long",
                                          year: "numeric",
                                          hour: "2-digit",
                                          minute: "2-digit",
                                        })}
                                      </p>
                                    </div>
                                    <span
                                      className={buttonVariants({
                                        variant: "ghost",
                                        size: "sm",
                                      })}
                                    >
                                      View
                                    </span>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    </TabsContent>
                  )}
                </Tabs>
              </div>
            )}
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
