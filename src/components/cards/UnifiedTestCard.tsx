import { UniversalTestCard } from "@/components/cards/UniversalTestCard";
import {
  fromLegacyUnified,
  type LegacyUnifiedProps,
} from "@/lib/universalTestAdapter";
import type { ProviderTestCardData } from "@/components/providers/ProviderTestCard";
import type { RouteOffer } from "@/lib/collection-routes";

/* ───────── Backwards-compatible props ───────── */
export interface UnifiedTestCardProps {
  priority?: boolean | "eager";
  imageSizes?: string;
  category: string;
  categoryColor?: string;
  badge?: string;
  name: string;
  description: string;
  biomarkers: number;
  results: string;
  collection: string;
  rating?: number;
  reviews?: number;
  /** The test alone. null means the provider gives no price, never £0.00. */
  price: number | null;
  /** The routes this card covers, cheapest first. Null when not known. */
  routes: readonly RouteOffer[] | null;
  markers?: string[];
  provider: string;
  url?: string;
  ctaLabel?: string;
  onCtaClick?: () => void;
  compareSelected?: boolean;
  onCompareToggle?: () => void;
  className?: string;
  testDetails?: ProviderTestCardData;
  /** Real provider flags; preferred over collection-text heuristics. */
  homeKitAvailable?: boolean | null;
  clinicVisitAvailable?: boolean | null;
}

/**
 * UnifiedTestCard — wrapper that renders the platform's universal test card
 * (matching the /at-home-tests design) using the legacy prop API so existing
 * callers don't need to change. Visual style now always matches AtHomeTestCard.
 */
export function UnifiedTestCard(props: UnifiedTestCardProps) {
  const data = fromLegacyUnified(props);
  return (
    <UniversalTestCard
      test={data}
      className={props.className}
      priority={props.priority}
      imageSizes={props.imageSizes}
    />
  );
}

export default UnifiedTestCard;
