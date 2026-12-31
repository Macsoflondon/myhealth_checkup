import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

import BrowseByCategoryBar from "@/components/layout/BrowseByCategoryBar";
import { DesktopCategoryToolbar } from "@/components/layout/DesktopCategoryToolbar";

import {
  HERO_COPY,
  HERO_CROSSFADE_MS,
  HERO_POSTER_SRC,
  HERO_POSTER_WEBP_SRCSET,
  HERO_STILL_HOLD_MS,
  FIRST_SLIDE_AVIF_SRCSET,
  FIRST_SLIDE_LQIP,
  HERO_STEPS,
  heroCopyKey,
  heroSequence,
  nextHeroIndex,
  type HeroStillCopy,
  type HeroStillStep,
  type HeroStep,
} from "@/components/sections/hero-slides";
import heroVideoMp4 from "@/assets/hero/hero-video.mp4.asset.json";
import heroVideoWebm from "@/assets/hero/hero-video.webm.asset.json";
import heroVideoPhoneMp4 from "@/assets/hero/hero-video-mobile.mp4.asset.json";

/** "pending" until the browser has been asked what it can take. */
type HeroMode = "pending" | "video" | "stills";

const TICK_MS = 200;
/** Stop a scene just before its last frame so the next scene never flashes. */
const SCENE_END_MARGIN = 0.05;

const isStill = (step: HeroStep | undefined): step is HeroStillStep =>
  step?.kind === "still";

const copyLayout = (align: "left" | "right"): string =>
  [
    // Phones: copy sits over the picture itself (daylight photos, the white
    // phone screen in the last scene), so every block gets the strong top wash.
    "items-start pt-10 bg-gradient-to-b from-brand-navy/85 via-brand-navy/55 to-transparent",
    align === "right"
      ? "sm:bg-gradient-to-l sm:from-brand-navy/90 sm:via-brand-navy/50 sm:to-transparent justify-end text-right"
      : "sm:bg-gradient-to-r sm:from-brand-navy/90 sm:via-brand-navy/50 sm:to-transparent justify-start text-left",
  ].join(" ");

const COPY_SHELL =
  "pointer-events-none absolute inset-0 z-10 flex px-5 transition-opacity ease-in-out sm:items-center sm:px-10 sm:pb-0 sm:pt-0 md:px-12 lg:px-16 xl:px-20";
const COPY_BOX =
  "@container w-full max-w-4xl text-primary-foreground max-sm:drop-shadow-[0_1px_6px_var(--color-brand-navy)] sm:w-[var(--copy-width-t)] sm:min-w-[19rem] lg:w-[var(--copy-width-d)]";
const EYEBROW =
  "mb-3 whitespace-nowrap text-xs font-bold uppercase tracking-[0.18em] text-brand-turquoise sm:text-sm";
const HEADLINE =
  "font-display text-[clamp(1.5rem,10cqw,3.5rem)] font-extrabold leading-[1.12]";
const SUPPORTING =
  "mt-3 max-w-[40ch] text-[clamp(0.875rem,3.4cqw,1.125rem)] [text-wrap:pretty] font-medium leading-relaxed text-primary-foreground/90 sm:mt-4";

function BrandRule({ right }: { right: boolean }) {
  return (
    <div
      aria-hidden
      className={`mt-4 flex h-1 w-28 overflow-hidden rounded-full max-[359px]:hidden sm:mt-5 sm:w-36 ${right ? "ml-auto" : ""}`}
    >
      <span className="w-2/3 bg-brand-turquoise" />
      <span className="w-1/3 bg-brand-pink" />
    </div>
  );
}

export default function HeroMasthead() {
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const freezeRef = useRef<HTMLCanvasElement>(null);
  const posterRef = useRef<HTMLImageElement>(null);
  const [posterLoaded, setPosterLoaded] = useState(false);
  useEffect(() => {
    // The photo can finish loading before hydration attaches onLoad.
    if (posterRef.current?.complete) setPosterLoaded(true);
  }, []);

  const [mode, setMode] = useState<HeroMode>("pending");
  const [reducedMotion, setReducedMotion] = useState(false);
  /** Below md: the same five scenes from the smaller 480p file. */
  const [phone, setPhone] = useState(false);
  // Nothing beyond the first photo is fetched until the page has loaded and
  // the browser is idle, so the video and the later stills never compete with
  // the HTML, CSS, scripts and the first-paint photo (the LCP element).
  const [idleReady, setIdleReady] = useState(false);
  /** -1 is the first-paint photo; otherwise an index into `sequence`. */
  const [index, setIndex] = useState(-1);
  const [previousStillId, setPreviousStillId] = useState<string | null>(null);
  const [mountedStills, setMountedStills] = useState<readonly string[]>([]);
  const [userPaused, setUserPaused] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [onScreen, setOnScreen] = useState(true);
  // Scene-to-scene changes: the outgoing frame is held on a canvas above the
  // video and fades out once the next scene is playing beneath it.
  const [frameHeld, setFrameHeld] = useState(false);

  const running = !userPaused && tabVisible && onScreen;
  const sequence = useMemo(
    () => (mode === "pending" ? [] : heroSequence(mode === "video")),
    [mode],
  );
  const step = index >= 0 ? sequence[index] : undefined;

  useEffect(() => {
    const connection = (
      navigator as Navigator & {
        connection?: { effectiveType?: string };
      }
    ).connection;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    setReducedMotion(reduce);
    // Everyone gets the video, including reduced-motion and Save-Data
    // visitors (owner's decision, 08/12/2026): the scenes are part of the
    // hero, the pause button stays, and only the zoom is off for reduced
    // motion. Only 2G-class connections, which cannot play it, get stills.
    // Phones play the scenes too (owner's decision, 08/12/2026, replacing the
    // 27/11/2026 stills-only rule), from the 480p file with the same cuts.
    setPhone(!window.matchMedia("(min-width: 768px)").matches);
    const noVideo = /(^|-)2g$/.test(connection?.effectiveType ?? "");
    setMode(noVideo ? "stills" : "video");

    const idleWindow = window as Window & {
      requestIdleCallback?: (
        cb: () => void,
        opts?: { timeout: number },
      ) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    let cancelled = false;
    let idleHandle: number | undefined;
    let timer: number | undefined;
    const allow = () => {
      if (!cancelled) setIdleReady(true);
    };
    const scheduleWhenIdle = () => {
      if (idleWindow.requestIdleCallback) {
        idleHandle = idleWindow.requestIdleCallback(allow, { timeout: 3000 });
      } else {
        timer = window.setTimeout(allow, 1500);
      }
    };
    if (document.readyState === "complete") scheduleWhenIdle();
    else window.addEventListener("load", scheduleWhenIdle, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener("load", scheduleWhenIdle);
      if (idleHandle !== undefined) idleWindow.cancelIdleCallback?.(idleHandle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  // Pause while the tab is hidden or the hero is scrolled out of view.
  useEffect(() => {
    const onVisibility = () =>
      setTabVisible(document.visibilityState !== "hidden");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    const stage = stageRef.current;
    let observer: IntersectionObserver | undefined;
    if (stage && "IntersectionObserver" in window) {
      observer = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (entry) setOnScreen(entry.isIntersecting);
      });
      observer.observe(stage);
    }
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, []);

  const fallBackToStills = useCallback(() => {
    setIndex(-1);
    setMode("stills");
  }, []);

  const advance = useCallback(() => {
    setIndex((current) => {
      const leaving = current >= 0 ? sequence[current] : undefined;
      setPreviousStillId(isStill(leaving) ? leaving.id : null);
      return nextHeroIndex(current, sequence.length);
    });
  }, [sequence]);

  // Release the outgoing still once the incoming one has faded in over it.
  useEffect(() => {
    if (previousStillId === null) return;
    const timer = window.setTimeout(
      () => setPreviousStillId(null),
      HERO_CROSSFADE_MS + 50,
    );
    return () => window.clearTimeout(timer);
  }, [previousStillId, index]);

  // Mount the current still and the one after it, never further ahead.
  useEffect(() => {
    if (!idleReady || sequence.length === 0) return;
    const wanted: string[] = [];
    if (isStill(step)) wanted.push(step.id);
    for (let offset = 1; offset <= sequence.length; offset += 1) {
      const candidate =
        sequence[(Math.max(index, -1) + offset) % sequence.length];
      if (isStill(candidate)) {
        wanted.push(candidate.id);
        break;
      }
    }
    setMountedStills((mounted) => {
      const missing = wanted.filter((id) => !mounted.includes(id));
      return missing.length === 0 ? mounted : [...mounted, ...missing];
    });
  }, [idleReady, index, sequence, step]);

  // Hold timer for the first-paint photo (stills mode) and every still. It
  // counts only while the rotation is running, so pausing keeps the place.
  const elapsedRef = useRef(0);
  useEffect(() => {
    elapsedRef.current = 0;
  }, [index, mode]);
  const holdMs =
    mode === "stills" && index === -1
      ? HERO_STILL_HOLD_MS
      : isStill(step)
        ? step.holdMs
        : null;
  useEffect(() => {
    if (holdMs === null || !running) return;
    const timer = window.setInterval(() => {
      elapsedRef.current += TICK_MS;
      if (elapsedRef.current >= holdMs) {
        elapsedRef.current = 0;
        advance();
      }
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [advance, holdMs, running]);

  // Video mode starts with scene 1 as soon as the video may load. Its first
  // frame is the first-paint photo, so the start is seamless.
  const videoMounted = mode === "video" && idleReady;
  useEffect(() => {
    if (videoMounted && index === -1) setIndex(0);
  }, [videoMounted, index]);

  const enteredSceneRef = useRef(-1);
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !videoMounted) return;
    // iOS Safari only autoplays when the muted attribute is present in the
    // DOM; React's `muted` prop sets the property but not the attribute.
    video.setAttribute("muted", "");
    video.muted = true;
    video.defaultMuted = true;

    if (step?.kind !== "video") {
      video.pause();
      enteredSceneRef.current = -1;
      // Once the still has faded in over the video, cue the next scene
      // underneath so it is ready when the still fades out.
      const upcoming = sequence
        .slice(index + 1)
        .concat(sequence.slice(0, Math.max(index, 0)))
        .find((s) => s.kind === "video");
      if (upcoming?.kind !== "video") return;
      const timer = window.setTimeout(() => {
        video.currentTime = upcoming.start;
      }, HERO_CROSSFADE_MS + 100);
      return () => window.clearTimeout(timer);
    }

    if (enteredSceneRef.current !== index) {
      enteredSceneRef.current = index;
      if (Math.abs(video.currentTime - step.start) > SCENE_END_MARGIN) {
        video.addEventListener("seeked", () => setFrameHeld(false), {
          once: true,
        });
        video.currentTime = step.start;
      } else {
        setFrameHeld(false);
      }
    }
    if (!running) {
      video.pause();
      return;
    }

    const play = () => {
      if (video.paused) void video.play().catch(() => undefined);
    };
    // Low-power modes can refuse the first play(); retry once data is ready
    // and on the visitor's first interaction.
    const interactionEvents = ["pointerdown", "touchstart", "keydown"] as const;
    video.addEventListener("canplay", play);
    for (const e of interactionEvents)
      window.addEventListener(e, play, { passive: true });
    play();

    let frame = 0;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      video.pause();
      const following = sequence[nextHeroIndex(index, sequence.length)];
      const canvas = freezeRef.current;
      if (following?.kind === "video" && canvas) {
        // Scene to scene: hold this scene's last frame above the video so
        // the next scene crossfades in from it.
        try {
          canvas
            .getContext("2d")
            ?.drawImage(video, 0, 0, canvas.width, canvas.height);
          setFrameHeld(true);
        } catch {
          // No frame to hold: the next scene simply starts.
        }
      }
      advance();
    };
    const watch = () => {
      if (video.ended || video.currentTime >= step.end - SCENE_END_MARGIN) {
        finish();
        return;
      }
      frame = window.requestAnimationFrame(watch);
    };
    frame = window.requestAnimationFrame(watch);
    return () => {
      window.cancelAnimationFrame(frame);
      video.removeEventListener("canplay", play);
      for (const e of interactionEvents) window.removeEventListener(e, play);
    };
  }, [advance, index, running, sequence, step, videoMounted]);

  const stills = useMemo(() => heroSequence(false).filter(isStill), []);
  const activeStill = isStill(step) ? step : undefined;
  const copyKey = heroCopyKey(step);
  const mainCopyActive = copyKey === "main";
  // Every step with its own copy block; a scene and its still fallback share one.
  const ownCopyBlocks = useMemo(() => {
    const blocks: { key: string; copy: HeroStillCopy }[] = [];
    for (const candidate of HERO_STEPS) {
      const key = heroCopyKey(candidate);
      if (key === "main" || !candidate.copy) continue;
      if (!blocks.some((b) => b.key === key))
        blocks.push({ key, copy: candidate.copy });
    }
    return blocks;
  }, []);
  const mainSupporting = activeStill?.usesMainHeading
    ? activeStill.copy.supportingCopy
    : HERO_COPY.supportingCopy;
  const fade = { transitionDuration: `${HERO_CROSSFADE_MS}ms` };
  const mainRight = HERO_COPY.align === "right";
  // On phones the pause button sits on the side away from the copy, so it
  // never covers the last line or the brand rule on short screens.
  const copyRight = mainCopyActive
    ? mainRight
    : activeStill?.copy.align === "right";

  return (
    <section className="rounded-t-none rounded-b-none overflow-visible bg-[#081129] md:bg-white border-0 sm:border sm:border-b-0 sm:border-white/10 md:border-0 shadow-[0_30px_80px_rgba(8,17,41,0.10)] md:shadow-none px-3 sm:px-6 md:px-0 pt-0 pb-0 min-h-[68svh] sm:min-h-[100svh] flex flex-col">
      {/* Brand bar: wordmark, slogan and the menu drawer that carries every
          category and section link. The desktop pill toolbar was removed on
          29 October 2026, so the drawer is the nav entry point at all widths.
          No border here — the pink brand-bar line plus the stage's own inner
          turquoise divider form the top edge, mirroring the bottom divider. */}
      <div className="relative -mx-3 sm:-mx-6 md:mx-0 mt-0 order-1 flex flex-wrap items-center bg-white pb-0 md:pb-1 lg:bg-transparent lg:pb-0">
        <BrowseByCategoryBar placement="hero" />
        <DesktopCategoryToolbar />
      </div>

      {/* White breathing space between the pink brand-bar line and the video */}
      <div
        aria-hidden
        className="order-2 -mx-3 sm:-mx-6 md:mx-0 h-0 bg-white"
      />

      <div
        ref={stageRef}
        data-testid="hero-stage"
        data-hero-mode={mode}
        data-hero-step={step?.id ?? "first-photo"}
        data-hero-running={running ? "true" : "false"}
        className="relative overflow-hidden mt-0 -mx-3 sm:-mx-6 md:mx-0 flex-1 min-h-[34svh] sm:min-h-0 bg-[#081129] order-3 pb-16 md:pb-20 md:rounded-2xl md:border md:border-[rgba(34,192,212,0.35)] md:shadow-[0_0_0_1px_rgba(34,192,212,0.20),0_8px_28px_rgba(34,192,212,0.18)]"
      >
        {/* Blurred LQIP + gradient placeholder — fades out once the poster paints */}
        <div
          aria-hidden
          className={`absolute inset-0 scale-110 bg-cover bg-center blur-2xl transition-opacity duration-500 ${posterLoaded ? "opacity-0" : "opacity-100"}`}
          style={{ backgroundImage: `url("${FIRST_SLIDE_LQIP}")` }}
        />
        <div
          aria-hidden
          className={`absolute inset-0 bg-gradient-to-b from-[#081129]/40 via-[#081129]/10 to-[#081129]/60 transition-opacity duration-500 ${posterLoaded ? "opacity-0" : "opacity-100"}`}
        />

        <div
          className="absolute inset-0"
          style={{
            ["--copy-width-t" as string]: HERO_COPY.copyWidthTablet,
            ["--copy-width-d" as string]: HERO_COPY.copyWidthDesktop,
          }}
          data-testid="hero-slide-1"
          data-active="true"
        >
          <div className="hero-slide absolute inset-0">
            {/* First photo: visible from first paint and the LCP element. The
                route head preloads the matching AVIF candidate. */}
            <picture>
              <source
                type="image/avif"
                srcSet={FIRST_SLIDE_AVIF_SRCSET}
                sizes="100vw"
              />
              <source
                type="image/webp"
                srcSet={HERO_POSTER_WEBP_SRCSET}
                sizes="100vw"
              />
              <img
                ref={posterRef}
                src={HERO_POSTER_SRC}
                alt={HERO_COPY.alt}
                width={1280}
                height={720}
                sizes="100vw"
                loading="eager"
                fetchPriority="high"
                decoding="async"
                onLoad={() => setPosterLoaded(true)}
                className="absolute inset-0 h-full w-full object-cover object-[80%_center] sm:object-center"
              />
            </picture>
            {videoMounted && (
              <video
                ref={videoRef}
                data-testid="hero-video"
                className="absolute inset-0 h-full w-full object-cover object-[80%_center] sm:object-center"
                muted
                playsInline
                preload="metadata"
                aria-hidden
                // A break in a file that had started to play. React also passes
                // up an error on a source, and the first file is not the last.
                onError={(event) => {
                  if (event.target === event.currentTarget) fallBackToStills();
                }}
              >
                {phone ? (
                  <source
                    src={heroVideoPhoneMp4.url}
                    type="video/mp4"
                    onError={fallBackToStills}
                  />
                ) : (
                  <>
                    <source src={heroVideoMp4.url} type="video/mp4" />
                    {/* An error on the last source means no file is left. */}
                    <source
                      src={heroVideoWebm.url}
                      type="video/webm"
                      onError={fallBackToStills}
                    />
                  </>
                )}
              </video>
            )}
            {videoMounted && (
              <canvas
                ref={freezeRef}
                width={1280}
                height={720}
                aria-hidden
                data-testid="hero-frame-hold"
                className={`pointer-events-none absolute inset-0 h-full w-full object-cover object-[80%_center] ease-in-out sm:object-center ${frameHeld ? "opacity-100" : "opacity-0 transition-opacity"}`}
                style={frameHeld ? undefined : fade}
              />
            )}
            {stills.map((still) => {
              const active = activeStill?.id === still.id;
              // The outgoing still stays opaque beneath the incoming one, so
              // a still-to-still change never shows the layer below.
              const held =
                !active && previousStillId === still.id && Boolean(activeStill);
              // Keeps zooming while it fades out, so it never snaps back.
              const zooming =
                still.zoom &&
                !reducedMotion &&
                (active || previousStillId === still.id);
              return (
                <div
                  key={still.id}
                  data-testid={`hero-still-${still.id}`}
                  data-active={active ? "true" : "false"}
                  className={`absolute inset-0 overflow-hidden transition-opacity ease-in-out ${active ? "z-[2] opacity-100" : held ? "z-[1] opacity-100" : "z-[1] opacity-0"}`}
                  style={fade}
                >
                  {mountedStills.includes(still.id) ? (
                    <picture>
                      {still.image.mobile ? (
                        <>
                          <source
                            media="(max-width: 767px)"
                            type="image/avif"
                            srcSet={still.image.mobile.avifSrcSet}
                            sizes="100vw"
                          />
                          <source
                            media="(max-width: 767px)"
                            type="image/webp"
                            srcSet={still.image.mobile.webpSrcSet}
                            sizes="100vw"
                          />
                        </>
                      ) : null}
                      <source
                        type="image/avif"
                        srcSet={still.image.avifSrcSet}
                        sizes="100vw"
                      />
                      <source
                        type="image/webp"
                        srcSet={still.image.webpSrcSet}
                        sizes="100vw"
                      />
                      <img
                        src={still.image.src}
                        alt={still.image.alt}
                        width={1200}
                        height={675}
                        sizes="100vw"
                        loading="lazy"
                        decoding="async"
                        data-zoom={zooming ? "true" : "false"}
                        data-paused={running ? "false" : "true"}
                        className={`absolute inset-0 h-full w-full object-cover object-center ${zooming ? "hero-kit-zoom" : ""}`}
                      />
                    </picture>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Main copy: the page's only H1. It stays in the document for the
              whole rotation; nothing here is a live region, so screen readers
              are not interrupted when the step changes. */}
          <div
            data-testid="hero-copy-main"
            data-active={mainCopyActive ? "true" : "false"}
            className={`${COPY_SHELL} ${copyLayout(HERO_COPY.align ?? "left")} ${mainCopyActive ? "opacity-100" : "opacity-0"}`}
            style={fade}
          >
            <div className={COPY_BOX}>
              <p className={EYEBROW}>{HERO_COPY.eyebrow}</p>
              <h1 className={HEADLINE}>
                {(HERO_COPY.headlineLines ?? []).map((line) => (
                  <span key={line} className="block whitespace-nowrap">
                    {line}{" "}
                  </span>
                ))}
              </h1>
              <p className={`${SUPPORTING} ${mainRight ? "ml-auto" : ""}`}>
                {mainSupporting}
              </p>
              <BrandRule right={mainRight} />
            </div>
          </div>

          {ownCopyBlocks.map(({ key, copy }) => {
            const active = copyKey === key;
            const right = copy.align === "right";
            return (
              <div
                key={key}
                data-testid={`hero-copy-${key}`}
                data-active={active ? "true" : "false"}
                className={`${COPY_SHELL} ${copyLayout(copy.align)} ${active ? "opacity-100" : "opacity-0"}`}
                style={fade}
              >
                <div className={COPY_BOX}>
                  <p className={EYEBROW}>{copy.eyebrow}</p>
                  <p className={HEADLINE}>
                    {copy.headlineLines.map((line) => (
                      <span key={line} className="block whitespace-nowrap">
                        {line}{" "}
                      </span>
                    ))}
                  </p>
                  <p className={`${SUPPORTING} ${right ? "ml-auto" : ""}`}>
                    {copy.supportingCopy}
                  </p>
                  <BrandRule right={right} />
                </div>
              </div>
            );
          })}
        </div>

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#081129]/10 via-transparent to-[#081129]/15" />

        {/* Stop/start for the rotation (WCAG 2.2.2). Hidden from view at the
            owner's request (08/12/2026): it appears only when reached with
            the keyboard, and takes no taps or clicks while hidden. */}
        <button
          type="button"
          onClick={() => setUserPaused((paused) => !paused)}
          aria-label={userPaused ? "Play hero rotation" : "Pause hero rotation"}
          data-side={copyRight ? "left" : "right"}
          className={`absolute bottom-4 ${copyRight ? "left-4" : "right-4"} md:right-auto md:left-6 z-20 pointer-events-none opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100 inline-flex h-11 w-11 items-center justify-center rounded-full border border-white/40 bg-brand-navy/70 text-primary-foreground backdrop-blur-sm transition-colors hover:bg-brand-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-turquoise md:bottom-6`}
        >
          {userPaused ? (
            <Play aria-hidden className="h-5 w-5" />
          ) : (
            <Pause aria-hidden className="h-5 w-5" />
          )}
        </button>

        {/* Turquoise section dividers — inside the rounded stage so they stop at the curve */}
        <div className="absolute top-0 inset-x-0 w-full max-w-none z-10 border-t-2 border-[#22c0d4]" />
        <div className="absolute bottom-0 inset-x-0 w-full max-w-none z-10 h-[3px] bg-gradient-to-r from-brand-turquoise via-brand-pink to-brand-turquoise" />
      </div>
    </section>
  );
}
