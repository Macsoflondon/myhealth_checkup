// The hero's first frame, on its own so the home route's preload hint does
// not pull every hero slide into the entry script of every page.
// Still of the hero video's first frame, so the photo that paints first
// matches the loop that fades in over it. Source is 1280x720, so no larger
// candidate is generated.
import heroStill480Avif from "@/assets/hero/generated/hero-video-still-480.avif";
import heroStill768Avif from "@/assets/hero/generated/hero-video-still-768.avif";
import heroStill1280Avif from "@/assets/hero/generated/hero-video-still-1280.avif";
import heroStill480Webp from "@/assets/hero/generated/hero-video-still-480.webp";
import heroStill768Webp from "@/assets/hero/generated/hero-video-still-768.webp";
import heroStill1280Webp from "@/assets/hero/generated/hero-video-still-1280.webp";


const srcSet = (
  ...candidates: ReadonlyArray<readonly [string, number]>
): string => candidates.map(([url, width]) => `${url} ${width}w`).join(", ");

/** Hero photo shown from first paint and while the video loads. */
export const HERO_POSTER_SRC: string = heroStill1280Webp;
export const HERO_POSTER_WEBP_SRCSET: string = srcSet(
  [heroStill480Webp, 480],
  [heroStill768Webp, 768],
  [heroStill1280Webp, 1280],
);

export const FIRST_SLIDE_PRELOAD_HREF: string = heroStill1280Avif;
export const FIRST_SLIDE_AVIF_SRCSET: string = srcSet(
  [heroStill480Avif, 480],
  [heroStill768Avif, 768],
  [heroStill1280Avif, 1280],
);
