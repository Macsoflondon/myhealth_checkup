import { providerUrlRel } from "@/lib/affiliate/commission-disclosure";
import { cn } from "@/lib/utils";
import { useProviderRatings } from "@/hooks/queries/useProviderRatings";
import {
  formatCheckedDate,
  formatReviewCount,
} from "@/lib/provider-rating-lookup";

const LINK = "underline underline-offset-2 hover:text-brand-pink";

interface ProviderRatingBadgeProps {
  /** Provider ID, alias or display name. */
  provider: string | null | undefined;
  className?: string;
}

/**
 * The review score a provider states on its own website, in one sentence: the
 * platform it names, a link to the page that states it, the date we checked and a
 * link to the provider's listing, so that a visitor can check the score there.
 * Renders nothing while loading, or when there is no rating recent enough to
 * show.
 */
export function ProviderRatingBadge({
  provider,
  className,
}: ProviderRatingBadgeProps) {
  const { getRating } = useProviderRatings();
  const r = getRating(provider);
  if (!r) return null;
  const reviews =
    r.reviewCount === null
      ? ""
      : ` from ${formatReviewCount(r.reviewCount)} ${r.reviewCount === 1 ? "review" : "reviews"}`;
  return (
    <span className={cn("text-xs leading-relaxed", className)}>
      <span className="font-semibold">{r.rating.toFixed(1)} out of 5</span> on{" "}
      {r.platform}
      {reviews}, as stated on{" "}
      <a
        href={r.sourceUrl}
        target="_blank"
        rel={providerUrlRel(r.sourceUrl, "noopener noreferrer nofollow")}
        className={LINK}
        onClick={(e) => e.stopPropagation()}
      >
        the provider’s website
      </a>
      . Checked {formatCheckedDate(r.checkedAt)}.{" "}
      <a
        href={r.listingUrl}
        target="_blank"
        rel={providerUrlRel(r.listingUrl, "noopener noreferrer nofollow")}
        className={LINK}
        onClick={(e) => e.stopPropagation()}
      >
        See the listing on {r.platform}
      </a>
    </span>
  );
}
