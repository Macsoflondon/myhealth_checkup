import { useState } from "react";
import { Pause, Play } from "lucide-react";
import {
  useCompositorMarquee,
  useVisibleActivity,
} from "@/hooks/use-visible-activity";

const categories = [
  "Cancer Screening",
  "Heart Health",
  "Hormone Health",
  "Men's Health",
  "Women's Health & Fertility",
  "Diabetes & Blood Sugar",
  "Gut Health",
  "Vitamin & Nutrient Testing",
  "Comprehensive Blood Panels",
  "Thyroid Function",
  "Longevity Tests",
  "Fitness & Performance",
  "Iron & Anaemia",
];

const SETS = 8;

interface TestCategoryTickerProps {
  /**
   * "section" — default full-width navy strip used between page sections.
   * "inline" — transparent background, navy text, tighter padding for use
   *            inside the pearl hero footer.
   */
  variant?: "section" | "inline";
  className?: string;
}

const TestCategoryTicker = ({
  variant = "section",
  className = "",
}: TestCategoryTickerProps) => {
  // The browser moves the strip with a CSS animation, so no script runs for a
  // frame. It stops off screen, in a hidden tab, under the pointer, for a
  // visitor who asks for less motion, and with the button.
  const { ref: trackRef, active } = useVisibleActivity<HTMLDivElement>();
  const [paused, setPaused] = useState(false);
  useCompositorMarquee(trackRef, categories.length);
  const items = Array.from({ length: SETS }, () => categories).flat();

  const isInline = variant === "inline";

  const wrapperClass = isInline
    ? `group/ticker overflow-hidden select-none relative ${className}`
    : `group/ticker bg-brand-navy overflow-hidden select-none relative ${className}`;

  const innerPad = isInline ? "py-1.5 sm:py-2" : "py-2.5 sm:py-3";

  const textClass = isInline
    ? "font-heading font-semibold text-xs sm:text-sm md:text-base tracking-wider uppercase px-3 sm:px-5 text-[#081129]"
    : "font-heading font-semibold text-xs sm:text-sm md:text-base tracking-wider uppercase px-3 sm:px-5 text-white";

  return (
    <section className={wrapperClass} aria-label="Health test categories">
      <div className={innerPad}>
        <div
          className="ticker-viewport relative overflow-hidden"
          style={{
            maskImage:
              "linear-gradient(to right, transparent, black 8%, black 92%, transparent)",
            WebkitMaskImage:
              "linear-gradient(to right, transparent, black 8%, black 92%, transparent)",
          }}
        >
          <div
            ref={trackRef}
            data-active={active && !paused}
            className="performance-marquee flex whitespace-nowrap will-change-transform"
          >
            {items.map((cat, i) => (
              <span
                key={i}
                // One set to read. The copies only fill the loop.
                aria-hidden={i >= categories.length || undefined}
                className="flex items-center shrink-0"
              >
                <span className={textClass}>{cat}</span>
                <span
                  aria-hidden="true"
                  className="text-brand-pink text-lg px-1 sm:px-2"
                >
                  •
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setPaused((value) => !value)}
        aria-label={
          paused ? "Move the category strip" : "Pause the category strip"
        }
        className="absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full bg-brand-navy text-white opacity-0 transition-opacity focus-visible:opacity-100 group-hover/ticker:opacity-100"
      >
        {paused ? (
          <Play aria-hidden="true" className="h-3 w-3" />
        ) : (
          <Pause aria-hidden="true" className="h-3 w-3" />
        )}
      </button>
    </section>
  );
};

export default TestCategoryTicker;
