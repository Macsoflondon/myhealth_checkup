// Still of the hero video's first frame, so the photo that paints first
// matches the loop that fades in over it. Source is 1280x720, so no larger
// candidate is generated.
import heroStill480Avif from "@/assets/hero/generated/hero-video-still-480.avif";
import heroStill768Avif from "@/assets/hero/generated/hero-video-still-768.avif";
import heroStill1280Avif from "@/assets/hero/generated/hero-video-still-1280.avif";
import heroStill480Webp from "@/assets/hero/generated/hero-video-still-480.webp";
import heroStill768Webp from "@/assets/hero/generated/hero-video-still-768.webp";
import heroStill1280Webp from "@/assets/hero/generated/hero-video-still-1280.webp";

import wellness480Avif from "@/assets/hero/stock/wellness-desktop-480.avif.asset.json";
import wellness768Avif from "@/assets/hero/stock/wellness-desktop-768.avif.asset.json";
import wellness1200Avif from "@/assets/hero/stock/wellness-desktop-1200.avif.asset.json";
import wellness480Webp from "@/assets/hero/stock/wellness-desktop-480.webp.asset.json";
import wellness768Webp from "@/assets/hero/stock/wellness-desktop-768.webp.asset.json";
import wellness1200Webp from "@/assets/hero/stock/wellness-desktop-1200.webp.asset.json";
import ageing480Avif from "@/assets/hero/stock/ageing-desktop-480.avif.asset.json";
import ageing768Avif from "@/assets/hero/stock/ageing-desktop-768.avif.asset.json";
import ageing1200Avif from "@/assets/hero/stock/ageing-desktop-1200.avif.asset.json";
import ageing480Webp from "@/assets/hero/stock/ageing-desktop-480.webp.asset.json";
import ageing768Webp from "@/assets/hero/stock/ageing-desktop-768.webp.asset.json";
import ageing1200Webp from "@/assets/hero/stock/ageing-desktop-1200.webp.asset.json";
import screening480Avif from "@/assets/hero/stock/screening-desktop-480.avif.asset.json";
import screening768Avif from "@/assets/hero/stock/screening-desktop-768.avif.asset.json";
import screening1200Avif from "@/assets/hero/stock/screening-desktop-1200.avif.asset.json";
import screening480Webp from "@/assets/hero/stock/screening-desktop-480.webp.asset.json";
import screening768Webp from "@/assets/hero/stock/screening-desktop-768.webp.asset.json";
import screening1200Webp from "@/assets/hero/stock/screening-desktop-1200.webp.asset.json";
import wellnessMobile480Avif from "@/assets/hero/stock/wellness-mobile-480.avif.asset.json";
import wellnessMobile480Webp from "@/assets/hero/stock/wellness-mobile-480.webp.asset.json";
import wellnessMobile768Avif from "@/assets/hero/stock/wellness-mobile-768.avif.asset.json";
import wellnessMobile768Webp from "@/assets/hero/stock/wellness-mobile-768.webp.asset.json";
import ageingMobile480Avif from "@/assets/hero/stock/ageing-mobile-480.avif.asset.json";
import ageingMobile480Webp from "@/assets/hero/stock/ageing-mobile-480.webp.asset.json";
import ageingMobile768Avif from "@/assets/hero/stock/ageing-mobile-768.avif.asset.json";
import ageingMobile768Webp from "@/assets/hero/stock/ageing-mobile-768.webp.asset.json";
import screeningMobile480Avif from "@/assets/hero/stock/screening-mobile-480.avif.asset.json";
import screeningMobile480Webp from "@/assets/hero/stock/screening-mobile-480.webp.asset.json";
import screeningMobile768Avif from "@/assets/hero/stock/screening-mobile-768.avif.asset.json";
import screeningMobile768Webp from "@/assets/hero/stock/screening-mobile-768.webp.asset.json";
import jogging480Avif from "@/assets/hero/generated/jogging-woman-480.avif";
import jogging768Avif from "@/assets/hero/generated/jogging-woman-768.avif";
import jogging1200Avif from "@/assets/hero/generated/jogging-woman-1200.avif";
import jogging480Webp from "@/assets/hero/generated/jogging-woman-480.webp";
import jogging768Webp from "@/assets/hero/generated/jogging-woman-768.webp";
import jogging1200Webp from "@/assets/hero/generated/jogging-woman-1200.webp";
import kit480Avif from "@/assets/hero/generated/blood-test-kit-480.avif";
import kit768Avif from "@/assets/hero/generated/blood-test-kit-768.avif";
import kit1200Avif from "@/assets/hero/generated/blood-test-kit-1200.avif";
import kit1590Avif from "@/assets/hero/generated/blood-test-kit-1590.avif";
import kit480Webp from "@/assets/hero/generated/blood-test-kit-480.webp";
import kit768Webp from "@/assets/hero/generated/blood-test-kit-768.webp";
import kit1200Webp from "@/assets/hero/generated/blood-test-kit-1200.webp";
import kit1590Webp from "@/assets/hero/generated/blood-test-kit-1590.webp";

const srcSet = (
  ...candidates: ReadonlyArray<readonly [string, number]>
): string => candidates.map(([url, width]) => `${url} ${width}w`).join(", ");

const heroStillAvifSrcSet = srcSet(
  [heroStill480Avif, 480],
  [heroStill768Avif, 768],
  [heroStill1280Avif, 1280],
);
const heroStillWebpSrcSet = srcSet(
  [heroStill480Webp, 480],
  [heroStill768Webp, 768],
  [heroStill1280Webp, 1280],
);

export type HeroCopy = {
  alt: string;
  eyebrow?: string;
  headline?: string;
  /** Explicit line breaks for the headline, so wording never wraps awkwardly. */
  headlineLines?: readonly string[];
  supportingCopy?: string;
  /** Which side of the frame the copy sits on. Defaults to left. */
  align?: "left" | "right";
  copyWidthTablet: string;
  copyWidthDesktop: string;
  copyPlacementMobile: "top" | "bottom";
};

/** The single copy block shown over the looping hero video. */
export const HERO_COPY: HeroCopy = {
  alt: "Woman resting with a towel in a gym after a workout",
  eyebrow: "UK private blood tests",
  headline: "Compare private blood tests.",
  headlineLines: ["Compare private", "blood tests."],
  supportingCopy:
    "Compare nine UK providers by price, collection fees, biomarkers and typical result times.",
  align: "right",
  copyWidthTablet: "56%",
  copyWidthDesktop: "40%",
  copyPlacementMobile: "top",
};

/** Hero photo shown from first paint and while the video loads. */
export const HERO_POSTER_SRC: string = heroStill1280Webp;
export const HERO_POSTER_WEBP_SRCSET: string = heroStillWebpSrcSet;

export const FIRST_SLIDE_PRELOAD_HREF: string = heroStill1280Avif;
export const FIRST_SLIDE_AVIF_SRCSET: string = heroStillAvifSrcSet;

export const FIRST_SLIDE_LQIP =
  "data:image/webp;base64,UklGRr4AAABXRUJQVlA4ILIAAACQBQCdASogABIAPu1oq08ppiOiMBgIATAdiWcAADFw/x+iqfkBaAMQqMx6ScAJYwahBOfgAAD+1cZyaMXnnmixG/OkDLfX+3wwwh3p3r79Hv2D8m2WRvmnBoFR/goA1zkwvfGkT3NSwI8BWPyEyx5ivIExx2v8Yji1Alvi03e+VxF+PR87f6wH88/c+LSBT+uqqNGiaakpQuvpAl35NuGTXGvQnY9j9lQtZA3JeY7xIAAA";

export const HERO_CAPTION =
  "Your trusted platform for comparing private health and cancer screening tests.";

// ---------------------------------------------------------------------------
// Hero sequence, approved by the owner on 08/12/2026: five scenes from the
// existing hero video alternate with four stills and one slow-zoom section.
// ---------------------------------------------------------------------------

/** How long each still (and the zoom section) stays on screen. */
export const HERO_STILL_HOLD_MS = 12_000;
/** Crossfade between steps. */
export const HERO_CROSSFADE_MS = 600;
/** Slow zoom on the home test kit section: 100% to 108%. */
export const HERO_ZOOM_SECONDS = 10;

export type HeroStillImage = {
  src: string;
  avifSrcSet: string;
  webpSrcSet: string;
  /** Portrait crop of the same photo for phones (below md). */
  mobile?: { avifSrcSet: string; webpSrcSet: string };
  alt: string;
};

export type HeroStillCopy = {
  eyebrow: string;
  headlineLines: readonly [string, string];
  supportingCopy: string;
  align: "left" | "right";
};

export type HeroVideoStep = {
  kind: "video";
  id: string;
  /** What the scene shows, for maintainers. */
  description: string;
  /** Seconds into the hero video (30 fps, 32 s). */
  start: number;
  end: number;
  /** Own copy block shown while the scene plays; without it the H1 block shows. */
  copy?: HeroStillCopy;
  /** What visitors without video get in this scene's place. */
  stillFallback?: HeroStillStep;
};

export type HeroStillStep = {
  kind: "still";
  id: string;
  holdMs: number;
  /** True for the moving section: the photo zooms slowly while it holds. */
  zoom: boolean;
  /** True when this step shows the page's H1 block instead of its own. */
  usesMainHeading: boolean;
  copy: HeroStillCopy;
  image: HeroStillImage;
};

export type HeroStep = HeroVideoStep | HeroStillStep;

const scene = (
  id: string,
  description: string,
  start: number,
  end: number,
): HeroVideoStep => ({ kind: "video", id, description, start, end });

const HOME_KIT_COPY: HeroStillCopy = {
  eyebrow: "At-home blood test kits",
  headlineLines: ["Home test kits,", "side by side."],
  supportingCopy:
    "Check the sample method, lab accreditation and turnaround before you order.",
  align: "right",
};

/**
 * The kit photo with a slow CSS zoom. Visitors without video (phones,
 * Save-Data, 2G, reduced motion) get this in place of the kit video scene.
 */
export const HOME_KIT_STILL: HeroStillStep = {
  kind: "still",
  id: "home-test-kits",
  holdMs: HERO_STILL_HOLD_MS,
  zoom: true,
  usesMainHeading: false,
  copy: HOME_KIT_COPY,
  image: {
    src: kit1200Webp,
    avifSrcSet: srcSet(
      [kit480Avif, 480],
      [kit768Avif, 768],
      [kit1200Avif, 1200],
      [kit1590Avif, 1590],
    ),
    webpSrcSet: srcSet(
      [kit480Webp, 480],
      [kit768Webp, 768],
      [kit1200Webp, 1200],
      [kit1590Webp, 1590],
    ),
    alt: "Hands opening a home blood test kit on a kitchen worktop",
  },
};

// The three stock photos use the clean "-desktop" and "-mobile" crops. The
// "wellness-choice", "healthy-ageing" and "screening-clarity" files are the
// same photographs with old copy baked in, so they are not used here.
// Scene boundaries found with ffmpeg scene detection (threshold 0.25) on
// hero-video-scenes-v2.mp4/.webm: cuts at 5, 10, 15, 20 and 24 s of 32 s.
// The kit scene (24 to 32 s) is appended to the file but plays before the
// phone scene (20 to 24 s).
export const HERO_STEPS: readonly HeroStep[] = [
  scene("scene-gym", "Woman in the gym, sweating", 0, 5),
  {
    kind: "still",
    id: "preventative-screening",
    holdMs: HERO_STILL_HOLD_MS,
    zoom: false,
    usesMainHeading: false,
    copy: {
      eyebrow: "Preventative screening",
      headlineLines: ["Test early.", "Act on evidence."],
      supportingCopy:
        "Compare wellness, hormone and vitamin blood tests by price and biomarkers.",
      align: "left",
    },
    image: {
      src: wellness1200Webp.url,
      avifSrcSet: srcSet(
        [wellness480Avif.url, 480],
        [wellness768Avif.url, 768],
        [wellness1200Avif.url, 1200],
      ),
      webpSrcSet: srcSet(
        [wellness480Webp.url, 480],
        [wellness768Webp.url, 768],
        [wellness1200Webp.url, 1200],
      ),
      mobile: {
        avifSrcSet: srcSet(
          [wellnessMobile480Avif.url, 480],
          [wellnessMobile768Avif.url, 768],
        ),
        webpSrcSet: srcSet(
          [wellnessMobile480Webp.url, 480],
          [wellnessMobile768Webp.url, 768],
        ),
      },
      alt: "Woman stretching outdoors before a run",
    },
  },
  scene("scene-shoelace", "Man tying his shoelace and standing up", 5, 10),
  {
    kind: "still",
    id: "healthy-ageing",
    holdMs: HERO_STILL_HOLD_MS,
    zoom: false,
    usesMainHeading: false,
    copy: {
      eyebrow: "Healthy ageing",
      headlineLines: ["Health checks for", "the years ahead."],
      supportingCopy:
        "Compare heart, hormone and longevity blood tests from CQC-regulated providers.",
      align: "left",
    },
    image: {
      src: ageing1200Webp.url,
      avifSrcSet: srcSet(
        [ageing480Avif.url, 480],
        [ageing768Avif.url, 768],
        [ageing1200Avif.url, 1200],
      ),
      webpSrcSet: srcSet(
        [ageing480Webp.url, 480],
        [ageing768Webp.url, 768],
        [ageing1200Webp.url, 1200],
      ),
      mobile: {
        avifSrcSet: srcSet(
          [ageingMobile480Avif.url, 480],
          [ageingMobile768Avif.url, 768],
        ),
        webpSrcSet: srcSet(
          [ageingMobile480Webp.url, 480],
          [ageingMobile768Webp.url, 768],
        ),
      },
      alt: "Older couple walking through a park carrying yoga mats",
    },
  },
  scene("scene-cooking", "Two dads cooking with their daughter", 10, 15),
  {
    kind: "still",
    id: "cancer-screening",
    holdMs: HERO_STILL_HOLD_MS,
    zoom: false,
    usesMainHeading: false,
    copy: {
      eyebrow: "Private cancer screening",
      headlineLines: ["Cancer screening,", "clearly explained."],
      supportingCopy:
        "See what each screening test detects, its limits and its price in one place.",
      align: "left",
    },
    image: {
      src: screening1200Webp.url,
      avifSrcSet: srcSet(
        [screening480Avif.url, 480],
        [screening768Avif.url, 768],
        [screening1200Avif.url, 1200],
      ),
      webpSrcSet: srcSet(
        [screening480Webp.url, 480],
        [screening768Webp.url, 768],
        [screening1200Webp.url, 1200],
      ),
      mobile: {
        avifSrcSet: srcSet(
          [screeningMobile480Avif.url, 480],
          [screeningMobile768Avif.url, 768],
        ),
        webpSrcSet: srcSet(
          [screeningMobile480Webp.url, 480],
          [screeningMobile768Webp.url, 768],
        ),
      },
      alt: "Woman talking with her doctor in a clinic waiting area",
    },
  },
  scene("scene-bench", "Woman sitting on the bench", 15, 20),
  {
    kind: "still",
    id: "blood-tests",
    holdMs: HERO_STILL_HOLD_MS,
    zoom: false,
    usesMainHeading: true,
    copy: {
      eyebrow: "UK private blood tests",
      headlineLines: ["Compare private", "blood tests."],
      supportingCopy:
        "Prices, biomarkers and turnaround for UK blood tests and cancer screening.",
      align: "right",
    },
    image: {
      src: jogging1200Webp,
      avifSrcSet: srcSet(
        [jogging480Avif, 480],
        [jogging768Avif, 768],
        [jogging1200Avif, 1200],
      ),
      webpSrcSet: srcSet(
        [jogging480Webp, 480],
        [jogging768Webp, 768],
        [jogging1200Webp, 1200],
      ),
      alt: "Woman jogging along a path at sunrise with a city skyline behind her",
    },
  },
  {
    ...scene("scene-kit", "Home blood test kit, slow push-in", 24, 32),
    copy: HOME_KIT_COPY,
    stillFallback: HOME_KIT_STILL,
  },
  scene("scene-phone", "Hand holding a phone at a kitchen table", 20, 24),
];

/**
 * The steps a visitor gets. Without video (phones, Save-Data, 2G, reduced
 * motion) only the stills and each scene's still fallback rotate.
 */
export const heroSequence = (videoEnabled: boolean): readonly HeroStep[] =>
  videoEnabled
    ? HERO_STEPS
    : HERO_STEPS.flatMap((s) =>
        s.kind === "still" ? [s] : s.stillFallback ? [s.stillFallback] : [],
      );

/**
 * Which copy block a step shows: "main" is the H1 block; anything else is
 * the id of a step's own block. A video scene and its still fallback share
 * one block.
 */
export const heroCopyKey = (step: HeroStep | undefined): string => {
  if (!step) return "main";
  if (step.kind === "still") return step.usesMainHeading ? "main" : step.id;
  return step.copy ? (step.stillFallback?.id ?? step.id) : "main";
};

/** Index of the step after `index`; -1 is the first-paint photo. */
export const nextHeroIndex = (index: number, length: number): number =>
  length === 0 ? -1 : (index + 1) % length;
