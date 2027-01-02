import { providerUrlRel } from "@/lib/affiliate/commission-disclosure";
import { cn } from "@/lib/utils";
import { useProviderRatings } from "@/hooks/queries/useProviderRatings";
import {
  formatCheckedDate,
  formatReviewCount,
} from "@/lib/provider-rating-lookup";

interface ProviderRatingBadgeProps {
  /** Provider ID, alias or display name. */
  provider: string | null | undefined;
  className?: string;
}

/**
 * The review score a provider states on its own website, in one sentence: the
 * platform it names, a link to the page that states it and the date we checked.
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
        className="underline underline-offset-2 hover:text-brand-pink"
        onClick={(e) => e.stopPropagation()}
      >
        the provider’s website
      </a>
      . Checked {formatCheckedDate(r.checkedAt)}
    </span>
  );
}
