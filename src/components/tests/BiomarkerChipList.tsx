import { countLabel } from "@/lib/count-label";
import { inSentence, namesHeading } from "@/lib/measured-label";
import { panelText } from "@/lib/resolve-test-fields";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";

const UTC_NAVY = "#081129";
const UTC_TINT = "#f1f5f9";

const DEFAULT_VISIBLE = 5;

interface BiomarkerChipListProps {
  /** Biomarker (or allergen/cancer type) names stored for this test. */
  biomarkers: string[];
  /** Count published by the provider, used to flag an incomplete stored list. */
  publishedCount?: number | null;
  /** Plural noun for what is measured, e.g. "biomarkers". */
  noun?: string;
  /** The provider's own words for that count, such as "Up to 150 biomarkers". */
  countLabel?: string | null;
  /** Visual treatment: navy chips (modal) or muted cards (detail page). */
  variant?: "chips" | "cards";
  className?: string;
}

/**
 * Shows the first five entries with a "Show N more" toggle. When the stored
 * list is shorter than the provider's published count, the heading states that
 * plainly rather than implying the shorter number is the full panel.
 */
export function BiomarkerChipList({
  biomarkers,
  publishedCount,
  noun = "biomarkers",
  countLabel: words,
  variant = "chips",
  className,
}: BiomarkerChipListProps) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();

  const title = `${noun.charAt(0).toUpperCase()}${noun.slice(1)} tested`;
  // A list that names a panel is worded as the card words it, never counted.
  const panel = panelText({
    count_label: words,
    biomarker_count: publishedCount,
    biomarkers_list: biomarkers,
  });

  if (biomarkers.length === 0 && panel)
    return (
      <div className={className}>
        <Heading>{title}</Heading>
        <p className="text-sm leading-relaxed text-[#081129]/80">{panel}</p>
      </div>
    );

  if (biomarkers.length === 0) {
    // A published count with no stored names is our capture gap, not a gap in
    // the provider's own information — never claim the provider withheld it.
    const countOnly = typeof publishedCount === "number" && publishedCount > 0;
    return (
      <div className={className}>
        <Heading>
          {countOnly && !words ? `${title} (${publishedCount})` : title}
        </Heading>
        <p className="text-sm italic text-[#081129]/50 leading-relaxed">
          {countOnly
            ? `The provider lists ${words ? inSentence(words) : countLabel(publishedCount, noun.replace(/s$/, ""), noun)} for this test. We are still collecting ${publishedCount === 1 ? "its name" : "the individual names"}.`
            : `We have no list of ${noun} recorded for this test.`}
        </p>
      </div>
    );
  }

  const headingLabel = panel
    ? `${title}: ${panel}`
    : namesHeading({
        noun,
        named: biomarkers.length,
        stated: publishedCount,
        countLabel: words,
      });

  const visible = expanded ? biomarkers : biomarkers.slice(0, DEFAULT_VISIBLE);
  const hiddenCount = biomarkers.length - DEFAULT_VISIBLE;

  return (
    <div className={className}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-2">
        <Heading>{headingLabel}</Heading>
        {hiddenCount > 0 && (
          <Button
            variant="link"
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            aria-controls={listId}
            className="inline-flex min-h-6 min-w-6 h-auto px-0 py-1 items-center text-xs font-semibold text-brand-turquoise-text underline underline-offset-2 hover:text-[#e70d69] transition-colors"
          >
            {expanded ? "Show less" : `Show ${hiddenCount} more`}
          </Button>
        )}
      </div>
      <div id={listId} className="flex flex-wrap gap-2">
        {visible.map((b, i) => (
          <span
            key={`${b}-${i}`}
            className={
              variant === "cards"
                ? "inline-flex items-center rounded-md border bg-muted/30 px-2.5 py-1.5 text-sm"
                : "inline-flex items-center rounded-full px-2.5 py-1 text-xs"
            }
            style={
              variant === "chips"
                ? {
                    background: UTC_TINT,
                    color: UTC_NAVY,
                    fontFamily: "Montserrat,sans-serif",
                  }
                : undefined
            }
          >
            {b}
          </span>
        ))}
      </div>
    </div>
  );
}

function Heading({ children }: { children: React.ReactNode }) {
  return (
    <h4 className="text-xs font-bold uppercase tracking-[0.12em] text-[#081129] font-[Montserrat] m-0">
      {children}
    </h4>
  );
}
