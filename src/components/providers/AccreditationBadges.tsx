import type { ReactNode } from "react";
import { CheckCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useProviderAccreditations } from "@/hooks/queries/useProviderAccreditations";

interface ProviderProps {
  /** Provider id, alias or slug. */
  providerId: string | null | undefined;
  className?: string;
}

interface ChipProps extends ProviderProps {
  /** What a table cell shows in place of a badge. A card passes nothing. */
  fallback?: ReactNode;
  /** Print the whole phrase where there is room for it, as on a provider page. */
  full?: boolean;
}

/** The mark a comparison table puts in a cell with no badge. */
export function NoAccreditationShown() {
  return (
    <span className="text-muted-foreground">
      <span aria-hidden="true">{"\u2014"}</span>
      <span className="sr-only">None shown</span>
    </span>
  );
}

/**
 * The short accreditation badges of a provider, for a card or a table cell.
 * They come from the accreditation record alone. A provider the record does
 * not show renders nothing, and so does a record that has not loaded.
 */
export function AccreditationChips({
  providerId,
  className,
  fallback = null,
  full = false,
}: ChipProps) {
  const { badgesFor } = useProviderAccreditations();
  const badges = badgesFor(providerId);
  if (badges.length === 0) return <>{fallback}</>;
  return (
    <>
      {badges.map((badge) => (
        <span
          key={badge.key}
          data-testid="accreditation-chip"
          data-accreditation={badge.key}
          title={badge.label}
          className={cn(
            "inline-flex items-center gap-0.5 font-semibold text-emerald-700",
            className,
          )}
        >
          <CheckCircle size={11} aria-hidden="true" className="shrink-0" />
          {full ? (
            <span>{badge.label}</span>
          ) : (
            <>
              <span aria-hidden="true">{badge.short}</span>
              <span className="sr-only">{badge.label}</span>
            </>
          )}
        </span>
      ))}
    </>
  );
}

interface DetailProps extends ProviderProps {
  /** Register and source links. Off inside a test card, which links only to our own pages and to booking. */
  showLinks?: boolean;
}

/**
 * What the record holds behind each badge: the laboratory or registered
 * name, the reference, the date checked and one sentence on what the scheme
 * covers. Renders nothing when the record shows nothing for the provider.
 */
export function AccreditationDetailList({
  providerId,
  className,
  showLinks = true,
}: DetailProps) {
  const { detailsFor } = useProviderAccreditations();
  const details = detailsFor(providerId);
  if (details.length === 0) return null;
  return (
    <ul
      data-testid="accreditation-details"
      className={cn("space-y-4 text-sm", className)}
    >
      {details.map((detail) => (
        <li key={detail.key} data-accreditation={detail.key}>
          <p className="flex items-start gap-2 font-semibold">
            <CheckCircle
              size={16}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-emerald-700"
            />
            <span>{detail.label}</span>
          </p>
          <dl className="mt-1 space-y-0.5 pl-6 text-muted-foreground">
            {detail.facts.map((fact) => (
              <div key={fact.term} className="flex flex-wrap gap-x-1">
                <dt className="font-medium">{fact.term}:</dt>
                <dd className="min-w-0 break-words">{fact.value}</dd>
              </div>
            ))}
          </dl>
          {showLinks && detail.links.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-x-4 pl-6">
              {detail.links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex min-h-6 items-center underline underline-offset-2"
                >
                  {link.text}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ))}
            </p>
          )}
          <p className="mt-1 pl-6 text-xs text-muted-foreground">
            {detail.note}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** True when the record shows at least one badge for the provider. */
export function useHasAccreditation(
  providerId: string | null | undefined,
): boolean {
  const { badgesFor } = useProviderAccreditations();
  return badgesFor(providerId).length > 0;
}
