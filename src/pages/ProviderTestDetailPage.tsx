import { useParams } from "@/lib/router-compat";
import { useState, useEffect } from "react";
import ProviderTestDetailTemplate, {
  ProviderTestData,
} from "@/components/templates/ProviderTestDetailTemplate";
import { getProviderConfig } from "@/constants/providerTestPageConfig";
import { findTestByIdOrSlug } from "@/utils/testSlugLookup";

interface ProviderTestDetailPageProps {
  providerId: string;
  /**
   * The test as loaded by the route loader (on the server for the first
   * page view, in the browser on later navigations). When present for the
   * current test id the page renders it straight away, with no loading
   * state and no second request.
   */
  initialTest?: ProviderTestData | null;
  /** The test id or slug that `initialTest` was loaded for. */
  initialTestKey?: string;
}

/**
 * One page for each test. The router keeps this component when a visitor goes
 * from one test to another, so the address is the key: nothing read or opened
 * for the last test (its price comparison above all) stays beside the next.
 */
export default function ProviderTestDetailPage(
  props: ProviderTestDetailPageProps,
) {
  const { testId } = useParams<{ testId: string }>();
  return (
    <TestPage
      key={`${props.providerId}/${testId}`}
      {...props}
      testId={testId}
    />
  );
}

function TestPage({
  providerId,
  initialTest = null,
  initialTestKey,
  testId,
}: ProviderTestDetailPageProps & { testId: string | undefined }) {
  const hasInitial = Boolean(initialTest) && initialTestKey === testId;
  const [test, setTest] = useState<ProviderTestData | null>(
    hasInitial ? initialTest : null,
  );
  const [loading, setLoading] = useState(!hasInitial);

  // The lookup could not run, which is not the same as finding nothing.
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const providerConfig = getProviderConfig(providerId)!;

  useEffect(() => {
    if (!testId) return;
    if (initialTest && initialTestKey === testId) {
      setTest(initialTest);
      setLoading(false);
      setFailed(false);
      return;
    }

    let cancelled = false;
    const fetchTest = async () => {
      setLoading(true);
      setFailed(false);
      let lookupFailed = false;
      let data: Awaited<ReturnType<typeof findTestByIdOrSlug>> = null;
      try {
        data = await findTestByIdOrSlug(providerId, testId);
      } catch (error) {
        console.error("[provider-test] lookup failed", error);
        lookupFailed = true;
      }
      if (cancelled) return;
      setTest(data);
      setFailed(lookupFailed);
      setLoading(false);
    };

    fetchTest();
    return () => {
      cancelled = true;
    };
  }, [testId, providerId, initialTest, initialTestKey, attempt]);

  return (
    <ProviderTestDetailTemplate
      test={test}
      providerConfig={providerConfig}
      isLoading={loading}
      onRetry={failed ? () => setAttempt((count) => count + 1) : undefined}
    />
  );
}
