import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Info, CheckCircle, HelpCircle, XCircle } from "lucide-react";
import {
  CANCER_BIOMARKERS,
  type CancerBiomarker,
  type CancerType,
} from "@/data/compare/cancerBiomarkers";
import { EnhancedTestData } from "@/types/comparison";

interface CancerBiomarkerGroupProps {
  selectedTests: EnhancedTestData[];
  cancerTypeFilter?: string;
}

const CANCER_TYPE_COLORS: Record<string, string> = {
  prostate: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
  ovarian: "bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-300",
  bowel:
    "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300",
  breast:
    "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300",
  liver: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300",
  testicular:
    "bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-300",
  pancreatic:
    "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300",
  lung: "bg-slate-100 text-brand-navy dark:bg-slate-900/30 dark:text-slate-300",
  colorectal:
    "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300",
};

/**
 * The names providers give each marker. Whole names only: until 31/12/2026 any
 * word of a marker's name counted, so the "ca" of "CA 19-9" and "CA 15-3" was
 * found in "Calcium" and the "free" of "Free PSA" in "Free T4", and a general
 * health panel was marked as including three cancer markers.
 */
const MARKER_NAMES: Readonly<Record<string, RegExp>> = {
  "psa-total": /\bpsa\b|\bprostate[\s-]*specific antigen\b/i,
  "psa-free":
    /\bfree[\s-]*(?:psa|prostate[\s-]*specific antigen)\b|\bprostate[\s-]*specific antigen,? (?:\(psa\) )?free\b|\bpsa,? free\b|\bf-?psa\b/i,
  ca125: /\b(?:ca|cancer antigen)[\s-]*125\b/i,
  cea: /\bcea\b|\bcarcino[\s-]?embryonic antigen\b/i,
  afp: /\bafp\b|\balpha[\s-]?(?:1[\s-])?f(?:o)?etoprotein\b/i,
  "ca19-9": /\b(?:ca|cancer antigen)[\s-]*19[\s.-]?9\b/i,
  "ca15-3": /\b(?:ca|cancer antigen)[\s-]*15[\s.-]?3\b/i,
  fit: /\bq?fit\b|\bfa?ecal immunochemical\b|\bha?emoglobin\b.*\b(?:stool|fa?ecal)\b/i,
};

/** A ratio or a risk score is worked out from PSA. It is not the marker. */
const DERIVED = /\bratio\b|\bscore\b/i;

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const namesMarker = (name: string, biomarker: CancerBiomarker): boolean => {
  if (DERIVED.test(name)) return false;
  if (
    biomarker.id === "psa-total" &&
    MARKER_NAMES["psa-free"]!.test(name) &&
    !/\btotal\b/i.test(name)
  )
    return false;
  const known =
    MARKER_NAMES[biomarker.id] ??
    new RegExp(`\\b${escaped(biomarker.name.replace(/\s*\(.*$/, ""))}\\b`, "i");
  return known.test(name);
};

export type MarkerCoverage = "included" | "not_listed" | "not_stated";

/**
 * Whether a test's own list names a marker. A name or description that
 * mentions it is no evidence that the test measures it. A test with no list,
 * or with fewer names than the provider counts, states nothing either way.
 */
export function markerCoverage(
  test: Pick<EnhancedTestData, "biomarkersList" | "biomarkerCount">,
  biomarker: CancerBiomarker,
): MarkerCoverage {
  const list = test.biomarkersList ?? [];
  if (list.some((name) => namesMarker(name, biomarker))) return "included";
  return list.length === 0 || (test.biomarkerCount ?? 0) > list.length
    ? "not_stated"
    : "not_listed";
}

export const testIncludesBiomarker = (
  test: EnhancedTestData,
  biomarker: CancerBiomarker,
): boolean => markerCoverage(test, biomarker) === "included";

/**
 * Whether a cancer test belongs to one of the page's groups: its own list
 * names a marker of that cancer, or its name says the cancer. Whole words
 * only: "fit" was once found in "benefit". Several cancers at once means the
 * test says so, or names two of the markers.
 */
export function isForCancerType(
  test: EnhancedTestData,
  type: CancerType,
): boolean {
  if (type.id === "all") return true;
  const named = CANCER_BIOMARKERS.filter(
    (marker) =>
      type.biomarkers.includes(marker.id) &&
      testIncludesBiomarker(test, marker),
  ).length;
  const text =
    type.id === "multi"
      ? `${test.testName} ${test.description}`
      : test.testName;
  return (
    named >= (type.id === "multi" ? 2 : 1) ||
    type.nameTerms.some((term) =>
      new RegExp(`\\b${escaped(term)}\\b`, "i").test(text),
    )
  );
}

const COVERAGE_WORDS: Record<MarkerCoverage, string> = {
  included: "Included",
  not_listed: "Not listed",
  not_stated: "Not stated",
};

export function CancerBiomarkerGroup({
  selectedTests,
  cancerTypeFilter,
}: CancerBiomarkerGroupProps) {
  const filteredBiomarkers =
    cancerTypeFilter && cancerTypeFilter !== "all"
      ? CANCER_BIOMARKERS.filter((b) =>
          b.cancerTypes.includes(cancerTypeFilter),
        )
      : CANCER_BIOMARKERS;

  if (selectedTests.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Cancer biomarker coverage</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground text-sm">
            Select tests to compare their cancer biomarker coverage.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg flex items-center gap-2">
          Cancer biomarker coverage
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger aria-label="About this comparison">
                <Info className="h-4 w-4 text-muted-foreground" />
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                <p>
                  Shows which cancer biomarkers each provider names in its list
                  for the test.
                </p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {filteredBiomarkers.map((biomarker) => (
            <div key={biomarker.id} className="border rounded-lg p-4">
              <div className="flex items-start justify-between gap-4 mb-2">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <h4 className="font-medium">{biomarker.name}</h4>
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger aria-label={`About ${biomarker.name}`}>
                          <Info className="h-4 w-4 text-muted-foreground" />
                        </TooltipTrigger>
                        <TooltipContent className="max-w-sm">
                          <p className="font-medium mb-1">{biomarker.name}</p>
                          <p className="text-sm mb-2">
                            {biomarker.description}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {biomarker.clinicalSignificance}
                          </p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {biomarker.cancerTypes.map((type) => (
                      <Badge
                        key={type}
                        variant="secondary"
                        className={`text-xs ${CANCER_TYPE_COLORS[type] || ""}`}
                      >
                        {type.charAt(0).toUpperCase() + type.slice(1)}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 mt-3">
                {selectedTests.map((test) => {
                  const coverage = markerCoverage(test, biomarker);
                  const Icon =
                    coverage === "included"
                      ? CheckCircle
                      : coverage === "not_listed"
                        ? XCircle
                        : HelpCircle;
                  return (
                    <div
                      key={test.id}
                      className={`flex items-center gap-2 p-2 rounded text-sm ${
                        coverage === "included"
                          ? "bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-300"
                          : "bg-muted/50 text-muted-foreground"
                      }`}
                    >
                      <Icon
                        className="h-4 w-4 flex-shrink-0"
                        aria-hidden="true"
                      />
                      <span className="min-w-0">
                        <span className="block truncate">{test.provider}</span>
                        <span className="block break-words text-xs">
                          {test.testName}
                        </span>
                        <span className="block text-xs font-semibold">
                          {COVERAGE_WORDS[coverage]}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
