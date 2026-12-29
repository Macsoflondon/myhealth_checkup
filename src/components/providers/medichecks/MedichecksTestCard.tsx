import { UniversalTestCard } from "@/components/cards/UniversalTestCard";
import type { RouteOffer } from "@/lib/collection-routes";
import { fromMedichecksTest } from "@/lib/universalTestAdapter";

export interface MedichecksTestCardProps {
  id: string;
  testName: string;
  description: string | null;
  tagline?: string | null;
  isNew?: boolean;
  turnaroundDays?: number | null;
  biomarkerCount: number | null;
  price: number | null;
  collectionRoutes: readonly RouteOffer[];
  sampleType: string | null;
  slug: string;
  imageUrl?: string | null;
}

/**
 * MedichecksTestCard — wrapper that renders the universal test card.
 * Prop API preserved for existing callers.
 */
const MedichecksTestCard = (props: MedichecksTestCardProps) => {
  const data = fromMedichecksTest(props);
  return <UniversalTestCard test={data} />;
};

export default MedichecksTestCard;
