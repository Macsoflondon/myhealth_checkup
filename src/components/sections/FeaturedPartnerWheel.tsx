"use client";

import { useFeaturedKits } from "@/hooks/queries/use-featured-kits";
import { useSoldOutTests } from "@/hooks/queries/useSoldOutTests";
import { SoldOutNotice } from "@/components/tests/SoldOutNotice";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { DetailDialog } from "@/components/common/DetailDialog";
import { DialogTitle } from "@/components/ui/dialog";
import { Link } from "@/lib/router-compat";
import { EyebrowBadge } from "@/components/ui/EyebrowBadge";
import { observeVisibleActivity } from "@/hooks/use-visible-activity";

const COMPARE_HREF_BY_NAME: Record<string, string> = {
  "Bowel Cancer Screening": "/tests/cancer",
  "HPV Cervical Cancer Screening": "/tests/cancer",
  "Early Cancer Screening": "/tests/cancer",
  "Lung Cancer Screening": "/tests/cancer",
  "Prostate PSA": "/tests/cancer",
  "Advanced Well Woman": "/tests/womens-health",
  "Female Hormone & Fertility": "/tests/hormones",
  "Advanced Well Man": "/tests/mens-health",
  "Premium Complete": "/wellness",
  "Sports & Fitness": "/sports-performance",
};
const compareHrefFor = (k: { name: string; compareHref?: string }) =>
  k.compareHref || COMPARE_HREF_BY_NAME[k.name] || "/compare";
const PROVIDER_HREF = "/provider/goodbody-clinic";

/**
 * A turning strip of one provider's test kits (Goodbody Clinic).
 *
 * Its label is "Featured Partner": the owner's wording, which he kept on
 * 02/01/2027. /how-we-rank says what the section is: we choose the provider by
 * hand, it does not pay for the section, and the section plays no part in the
 * order of any list. The strip has no "of the month" label and no provider
 * slogan.
 *
 * ORDER: A to Z by the kit's name, in code (`inOrder`), whatever order the
 * kits arrive in. It follows no price, commission or popularity. A kit whose
 * test the provider no longer sells is left out. Guard:
 * `__tests__/FeaturedPartnerWheel.test.tsx`.
 *
 * Each kit is a button drawn from the kit's name, sample type and colour. It
 * drifts when idle, waits while the pointer or the keyboard is on it, turns by
 * drag or with the two arrow buttons, and opens a dialog. Price, result time,
 * what it measures and the description come from the listed test.
 */

export type FeaturedKit = {
  name: string;
  /** Sample type shown on the face chip, e.g. "Blood Test", "Swab Test". */
  sample?: string;
  /** Hex accent colour for this kit's face + label. */
  accent?: string;
  provider?: string;
  /**
   * The last part of the test's page address on goodbodyclinic.com. The
   * price, result time, what the test measures and its description are read
   * from the listed test with this address. None of them is typed here.
   */
  slug?: string;
  /** Optional override for the "Compare this test" CTA destination. */
  compareHref?: string;
};

export type FeaturedPartnerWheelProps = {
  /** Your kits. Omit to use the built-in Goodbody set below. */
  kits?: FeaturedKit[];
  providerName?: string;
  /** Continuous gentle auto-rotation when idle. Default true. */
  autoRotate?: boolean;
  /** Auto-drift speed in cards/ms. Default 0.00009 (very slow). 0 = off. */
  autoDriftSpeed?: number;
  /**
   * Optional URL for a screen-blended texture in the face's coloured band
   * (matches the print artwork). Omit for a clean flat-colour band.
   */
  faceTexture?: string;
};

/* ---- geometry (matches the production design) ---- */
const CW = 196; // card width
const CH = 265; // card height
const FH = CH + 44; // full slot height incl. label
const SPACING = 250; // px between adjacent card centres
const RCURVE = 2100; // arc curvature (large => flat, gentle drop)
const TILT = 1; // tangent-tilt factor
const FADE0 = 545; // |x| where cards start to fade
const FADE1 = 920; // |x| where cards are fully faded

const HEAD = "'Montserrat', sans-serif";
const BODY = "Montserrat, sans-serif";

const DEFAULT_KITS: FeaturedKit[] = (() => {
  const P = "Goodbody Clinic";
  return [
    {
      name: "Bowel Cancer Screening",
      accent: "#1f55c4",
      sample: "Stool Test",
      provider: P,
      slug: "bowel-cancer-screening-test",
    },
    {
      name: "HPV Cervical Cancer Screening",
      accent: "#1f9bd6",
      sample: "Swab Test",
      provider: P,
      slug: "hpv-cervical-cancer-screening-home-test",
    },
    {
      name: "Advanced Well Woman",
      accent: "#1e9e5a",
      sample: "Blood Test",
      provider: P,
      slug: "advanced-well-woman-blood-test",
    },
    {
      name: "Female Hormone & Fertility",
      accent: "#e0156b",
      sample: "Blood Test",
      provider: P,
      slug: "female-hormone-and-fertility-blood-test",
    },
    {
      name: "Advanced Well Man",
      accent: "#2f74d0",
      sample: "Blood Test",
      provider: P,
      slug: "advanced-well-man-blood-test",
    },
    {
      name: "Prostate PSA",
      accent: "#1e9e5a",
      sample: "Blood Test",
      provider: P,
      slug: "prostate-psa-blood-test",
    },
    {
      name: "Premium Complete",
      accent: "#e0202a",
      sample: "Blood Test",
      provider: P,
      slug: "premium-complete-blood-test",
    },
    {
      name: "Early Cancer Screening",
      accent: "#1e9e5a",
      sample: "Blood Test",
      provider: P,
      slug: "trucheck-early-cancer-screening-blood-test",
    },
    {
      name: "Lung Cancer Screening",
      accent: "#e0202a",
      sample: "Blood Test",
      provider: P,
      slug: "lung-cancer-screening-test",
    },
    {
      name: "Sports & Fitness",
      accent: "#1e9e5a",
      sample: "Blood Test",
      provider: P,
      slug: "sports-and-fitness-blood-test",
    },
  ];
})();

const norm = (
  k: FeaturedKit,
): Required<Pick<FeaturedKit, "name">> & FeaturedKit => ({
  provider: "Goodbody Clinic",
  accent: "#1e9e5a",
  sample: "Blood Test",
  ...k,
});

/** The stated order: A to Z by name. */
const inOrder = (kits: readonly FeaturedKit[]): FeaturedKit[] =>
  [...kits].sort((a, b) => a.name.localeCompare(b.name, "en-GB"));

/**
 * Where card `i` of `count` sits when the wheel stands at `pos`. The server
 * render uses it at 0, so the kits show without a script.
 */
function place(i: number, count: number, pos: number, raised = false) {
  let rel = i - pos;
  rel = ((rel % count) + count) % count;
  if (rel > count / 2) rel -= count;
  const x = rel * SPACING;
  const y = (x * x) / (2 * RCURVE);
  const tilt = ((Math.atan(x / RCURVE) * 180) / Math.PI) * TILT;
  const ax = Math.abs(x);
  const scale = Math.max(0.8, 1 - ax * 0.00022) * (raised ? 1.1 : 1);
  const opacity =
    ax > FADE0 ? Math.max(0, 1 - (ax - FADE0) / (FADE1 - FADE0)) : 1;
  return {
    transform: `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${tilt.toFixed(3)}deg) scale(${scale.toFixed(3)})`,
    opacity: opacity.toFixed(3),
    zIndex: String(2000 - Math.round(ax) + (raised ? 9000 : 0)),
    pointerEvents: opacity > 0.15 ? ("auto" as const) : ("none" as const),
  };
}

/* ============================================================= *
 *  KitFace — the live, data-driven product-box face.            *
 *  Pure presentational; scales to its container via cqw units.  *
 * ============================================================= */
function KitFace({
  name,
  sample,
  accent = "#1e9e5a",
  texture,
}: {
  name: string;
  sample: string;
  accent?: string;
  texture?: string;
}) {
  return (
    <div
      style={
        {
          width: "100%",
          height: "100%",
          minHeight: "100%",
          background: "#fff",
          display: "flex",
          flexDirection: "column",
          containerType: "size",
          overflow: "hidden",
          fontFamily: BODY,
        } as React.CSSProperties
      }
    >
      {/* coloured band (+ optional screen-blended texture) */}
      <div
        style={{
          position: "relative",
          flex: "0 0 45%",
          background: accent,
          isolation: "isolate",
          overflow: "hidden",
        }}
      >
        {texture ? (
          <img
            src={texture}
            alt=""
            loading="lazy"
            decoding="async"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
              mixBlendMode: "screen",
              filter: "grayscale(1) contrast(1.05)",
            }}
          />
        ) : null}
      </div>
      {/* lower content */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          gap: "5%",
          padding: "7% 7% 7.5%",
        }}
      >
        {/* left rail: mark + GOODBODY */}
        <div
          style={{
            flex: "0 0 30%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            borderRight: "1px solid #eef1f5",
          }}
        >
          <div
            style={
              {
                flex: 0.82,
                width: "100%",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "flex-end",
                paddingBottom: "3.3cqw",
              } as React.CSSProperties
            }
          >
            <svg
              viewBox="0 0 48 48"
              style={{ width: "36%", minWidth: 13, height: "auto" }}
              fill="none"
              stroke="#0e1b3d"
              strokeWidth={1.5}
              strokeLinecap="round"
            >
              <line x1="24" y1="6" x2="24" y2="42" />
              <line x1="6" y1="24" x2="42" y2="24" />
              <line x1="11.3" y1="11.3" x2="36.7" y2="36.7" />
              <line x1="36.7" y1="11.3" x2="11.3" y2="36.7" />
              <line x1="24" y1="9" x2="24" y2="9.5" />
            </svg>
          </div>
          <div
            style={
              {
                flex: 1.18,
                width: "100%",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "flex-start",
                paddingTop: "1.5cqw",
              } as React.CSSProperties
            }
          >
            <div
              style={
                {
                  fontFamily: HEAD,
                  fontWeight: 600,
                  // Sized to the rail so "Goodbody" always fits on one line
                  // with "Clinic" beneath it, as on the provider's kit box.
                  fontSize: "4.1cqw",
                  lineHeight: 1.25,
                  letterSpacing: ".01em",
                  color: "#0e1b3d",
                  textAlign: "center",
                  whiteSpace: "nowrap",
                } as React.CSSProperties
              }
            >
              <span style={{ display: "block" }}>Goodbody</span>
              <span style={{ display: "block" }}>Clinic</span>
            </div>
          </div>
        </div>
        {/* right: name, sample chip, skeleton */}
        <div
          style={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={
              {
                flex: 0.82,
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-end",
                paddingBottom: "3.3cqw",
                overflow: "hidden",
              } as React.CSSProperties
            }
          >
            <div
              style={
                {
                  fontFamily: HEAD,
                  fontWeight: 800,
                  fontSize: "6.3cqw",
                  lineHeight: 1.05,
                  letterSpacing: "-.01em",
                  color: accent,
                  textWrap: "balance",
                } as React.CSSProperties
              }
            >
              {name}
            </div>
          </div>
          <div
            style={
              {
                flex: 1.18,
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-start",
                alignItems: "flex-start",
                gap: "3cqw",
              } as React.CSSProperties
            }
          >
            <span
              style={
                {
                  display: "inline-block",
                  fontFamily: HEAD,
                  fontWeight: 700,
                  fontSize: "max(12px, 3.6cqw)",
                  letterSpacing: ".03em",
                  color: "#fff",
                  background: "#0e1b3d",
                  borderRadius: ".5em",
                  padding: ".42em .9em",
                } as React.CSSProperties
              }
            >
              {sample}
            </span>
            <div
              style={
                {
                  display: "flex",
                  flexDirection: "column",
                  gap: "1.6cqw",
                  width: "100%",
                } as React.CSSProperties
              }
            >
              <span
                style={
                  {
                    height: "1.4cqw",
                    width: "84%",
                    background: "#e7ebf0",
                    borderRadius: 99,
                    display: "block",
                  } as React.CSSProperties
                }
              />
              <span
                style={
                  {
                    height: "1.4cqw",
                    width: "62%",
                    background: "#e7ebf0",
                    borderRadius: 99,
                    display: "block",
                  } as React.CSSProperties
                }
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================= *
 *  FeaturedPartnerWheel                                          *
 * ============================================================= */
export default function FeaturedPartnerWheel({
  kits,
  providerName = "Goodbody Clinic",
  autoRotate = true,
  autoDriftSpeed = 0.00009,
  faceTexture,
}: FeaturedPartnerWheelProps) {
  const listed = inOrder(kits && kits.length ? kits : DEFAULT_KITS).map(norm);
  // Price, result time, what the test measures and its description all come
  // from the listed test. Until they load the preview shows the name alone.
  const { isSoldOut } = useSoldOutTests();
  const { data: facts } = useFeaturedKits(
    listed.flatMap((kit) => (kit.slug ? [kit.slug] : [])),
  );
  // Each kit once around the wheel. A kit with no listed test is not for sale.
  const wheel = facts
    ? listed.filter((kit) => !kit.slug || facts[kit.slug])
    : listed;
  const factsOf = (kit: FeaturedKit) =>
    kit.slug ? facts?.[kit.slug] : undefined;

  // hover previews are a desktop affordance; touch taps go straight to the modal
  const canHover =
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(hover: hover)").matches;

  const activityRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [hovered, setHovered] = useState<number | null>(null);
  const [selKit, setSelKit] = useState<FeaturedKit | null>(null);
  /** The kit that opened the dialog, for the focus when it closes. */
  const opener = useRef<HTMLButtonElement | null>(null);

  // imperative rotation state (kept out of React so spinning never re-renders)
  const a = useRef({
    pos: 0,
    target: null as number | null,
    vel: 0,
    idleUntil: 0,
    dragging: false,
    lastX: 0,
    downX: 0,
    moved: false,
    /** The keyboard is on a kit: stand still. */
    focused: false,
  });
  // latest reactive state, readable inside the rAF loop
  const live = useRef({ hovered, selKit, autoRotate, autoDriftSpeed });
  live.current = { hovered, selKit, autoRotate, autoDriftSpeed };

  const apply = () => {
    const N = wheel.length;
    const hv = live.current.selKit ? null : live.current.hovered;
    for (let i = 0; i < N; i++) {
      const el = cardRefs.current[i];
      if (el) Object.assign(el.style, place(i, N, a.current.pos, hv === i));
    }
  };

  const startDrag = (e: React.PointerEvent) => {
    a.current.dragging = true;
    a.current.target = null;
    a.current.vel = 0;
    a.current.lastX = e.clientX;
    a.current.downX = e.clientX;
    a.current.moved = false;
    try {
      (e.target as Element).setPointerCapture?.(e.pointerId);
    } catch {
      /* pointer capture unsupported */
    }
  };

  /** Turn to a kit by the shorter way round. */
  const turnTo = (index: number) => {
    const N = wheel.length;
    const from = a.current.pos;
    let rel = (((index - from) % N) + N) % N;
    if (rel > N / 2) rel -= N;
    a.current.vel = 0;
    a.current.target = from + rel;
  };
  const step = (by: -1 | 1) => {
    a.current.vel = 0;
    a.current.target = Math.round(a.current.target ?? a.current.pos) + by;
    a.current.idleUntil = performance.now() + 4000;
  };

  const openKit = (kit: FeaturedKit, button: HTMLButtonElement) => {
    opener.current = button;
    setSelKit(kit);
    setHovered(null);
  };
  const closeKit = () => {
    setSelKit(null);
    setHovered(null);
  };

  useEffect(() => {
    apply();
    const st = a.current;

    const onMove = (e: PointerEvent) => {
      if (!st.dragging) return;
      if (Math.abs(e.clientX - st.downX) > 5) st.moved = true;
      if (e.cancelable) e.preventDefault();
      const dx = e.clientX - st.lastX;
      st.lastX = e.clientX;
      const dPos = -dx * 0.0042;
      st.pos += dPos;
      st.vel = dPos / 16;
      apply();
    };
    const onUp = () => {
      if (!st.dragging) return;
      st.dragging = false;
      st.idleUntil = performance.now() + 4000;
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    // A touch that scrolls the page ends here and sends no pointerup. Without
    // it the wheel stood still, and the next touch anywhere turned it.
    window.addEventListener("pointercancel", onUp);

    const clock = { last: performance.now(), raf: 0 };
    const loop = (now: number) => {
      const dt = Math.min(now - clock.last, 48);
      clock.last = now;
      tick(dt, now);
      apply();
      clock.raf = requestAnimationFrame(loop);
    };
    const tick = (dt: number, now: number) => {
      if (st.dragging) return;
      if (live.current.selKit) return; // frozen while modal open
      if (st.target !== null) {
        const diff = st.target - st.pos;
        if (Math.abs(diff) < 0.001) {
          st.pos = st.target;
          st.target = null;
        } else st.pos += diff * Math.min(1, dt * 0.01);
        return;
      }
      if (Math.abs(st.vel) > 1e-6) {
        st.pos += st.vel * dt;
        st.vel *= Math.pow(0.94, dt / 16);
        if (Math.abs(st.vel) < 1e-5) st.vel = 0;
        return;
      }
      if (live.current.autoRotate === false) return;
      if (live.current.hovered != null || st.focused) return;
      if (now < st.idleUntil) return;
      st.pos += live.current.autoDriftSpeed * dt; // gentle auto drift
    };
    const disconnect = activityRef.current
      ? observeVisibleActivity(
          activityRef.current,
          (active) => {
            cancelAnimationFrame(clock.raf);
            if (active) {
              clock.last = performance.now();
              clock.raf = requestAnimationFrame(loop);
            }
          },
          // Keeps drifting for reduced-motion visitors (owner's request).
          false,
        )
      : undefined;

    return () => {
      disconnect?.();
      cancelAnimationFrame(clock.raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wheel.length]);

  if (wheel.length === 0) return null;

  const preview = !selKit && hovered != null ? wheel[hovered] : null;

  return (
    <div ref={activityRef} style={{ fontFamily: BODY }}>
      <style>{`@keyframes gbpop{from{transform:translate(-50%,14px)}to{transform:translate(-50%,0)}}
.gbp-preview{display:flex;gap:22px;align-items:center;background:rgba(255,255,255,0.97);border-radius:22px;padding:22px 26px;box-shadow:0 30px 70px -22px rgba(0,0,0,.7);border:2px solid var(--color-brand-turquoise)}
.gbp-kit{appearance:none;border:0;padding:0;background:none;color:inherit;font:inherit;text-align:center;cursor:pointer}
.gbp-kit:focus-visible{outline:3px solid var(--color-brand-navy);outline-offset:6px;border-radius:24px}
.gbp-face{flex:none;width:88px;height:119px;border-radius:14px;overflow:hidden;box-shadow:0 8px 20px -10px rgba(8,17,41,.45)}
.gbp-text{flex:1;min-width:0;text-align:left}
.gbp-side{flex:none;max-width:190px;text-align:right;padding-left:8px;border-left:1px solid #eef2f5}
@media (max-width:640px){
.gbp-preview{flex-direction:column;align-items:stretch;gap:12px;padding:18px 20px}
.gbp-face{display:none}
.gbp-side{display:flex;max-width:none;align-items:baseline;justify-content:space-between;gap:12px;text-align:left;padding-left:0;border-left:none;border-top:1px solid #eef2f5;padding-top:12px}
.gbp-side .gbp-cta{margin-top:0!important}
}`}</style>

      <section
        className="isolate"
        style={{
          position: "relative",
          width: "100%",
          overflow: "hidden",
          padding: "40px 24px 48px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          backgroundColor: "#ffffff",
        }}
      >
        <EyebrowBadge
          label="Featured Partner"
          size="md"
          tone="onLight"
          className="[&>span[aria-hidden=true]]:block"
        />

        <h2 className="type-section-title mt-[22px] text-center text-brand-navy tracking-normal">
          Tests from {providerName}
        </h2>

        <div
          style={{
            position: "relative",
            width: 1160,
            maxWidth: "100%",
            height: "clamp(400px, 42vw, 420px)",
            marginTop: 8,
          }}
        >
          {/* drag-capture backdrop */}
          <div
            onPointerDown={startDrag}
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 0,
              cursor: "grab",
              touchAction: "pan-y",
            }}
          />

          {/* wheel */}
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: 210,
              width: 0,
              height: 0,
            }}
          >
            {wheel.map((k, i) => {
              const on = hovered === i;
              return (
                <button
                  key={k.slug ?? k.name}
                  type="button"
                  className="gbp-kit"
                  aria-label={`View details of ${k.name}`}
                  ref={(el) => {
                    cardRefs.current[i] = el;
                  }}
                  onMouseEnter={() => {
                    if (!selKit && canHover) setHovered(i);
                  }}
                  onMouseLeave={() => {
                    if (!selKit) setHovered(null);
                  }}
                  onPointerDown={startDrag}
                  onClick={(e) => {
                    // A drag that ends on a kit is not a press. A key press
                    // (detail 0) never follows one.
                    if (e.detail !== 0 && a.current.moved) return;
                    openKit(k, e.currentTarget);
                  }}
                  onFocus={(e) => {
                    if (!e.currentTarget.matches(":focus-visible")) return;
                    a.current.focused = true;
                    turnTo(i);
                  }}
                  onBlur={() => {
                    a.current.focused = false;
                  }}
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    width: CW,
                    height: FH,
                    marginLeft: -CW / 2,
                    marginTop: -FH / 2,
                    transformOrigin: "center center",
                    willChange: "transform, opacity",
                    backfaceVisibility: "hidden",
                    ...place(i, wheel.length, 0),
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      top: 0,
                      width: CW,
                      height: CH,
                      borderRadius: 24,
                      overflow: "hidden",
                      background: "#fff",
                      cursor: "pointer",
                      transition: "box-shadow .28s",
                      boxShadow: on
                        ? "0 30px 60px -24px rgba(8,17,41,.35),0 0 0 2px var(--color-brand-pink)"
                        : "0 22px 44px -26px rgba(8,17,41,.28),0 0 0 2px var(--color-brand-turquoise)",
                    }}
                  >
                    <KitFace
                      name={k.name}
                      sample={k.sample!}
                      accent={k.accent}
                      texture={faceTexture}
                    />
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      left: -22,
                      top: CH + 14,
                      width: CW + 44,
                      textAlign: "center",
                      fontFamily: HEAD,
                      fontWeight: 600,
                      fontSize: 13.5,
                      lineHeight: 1.2,
                      letterSpacing: ".01em",
                      color: on
                        ? "var(--color-brand-turquoise-text)"
                        : "#081129",
                      transition: "color .2s",
                      pointerEvents: "none",
                    }}
                  >
                    {k.name}
                  </div>
                </button>
              );
            })}
          </div>

          {/* hover preview */}
          {preview && (
            <div
              style={{
                position: "absolute",
                left: "50%",
                bottom: 40,
                width: 660,
                maxWidth: "92%",
                transform: "translateX(-50%)",
                zIndex: 20000,
                pointerEvents: "none",
                animation: "gbpop .26s cubic-bezier(.4,0,.2,1) both",
              }}
            >
              <div className="gbp-preview">
                <div className="gbp-face">
                  <KitFace
                    name={preview.name}
                    sample={preview.sample!}
                    accent={preview.accent}
                    texture={faceTexture}
                  />
                </div>
                <div className="gbp-text">
                  <div
                    style={{
                      fontFamily: HEAD,
                      fontWeight: 700,
                      fontSize: 12,
                      letterSpacing: ".16em",
                      textTransform: "uppercase",
                      color: "var(--color-brand-turquoise-text)",
                    }}
                  >
                    {preview.provider}
                  </div>
                  <div className="type-card-title mt-[3px] text-brand-navy tracking-normal">
                    {preview.name}
                  </div>
                  <p
                    className="line-clamp-4"
                    style={{
                      margin: "8px 0 0",
                      fontSize: 13.5,
                      lineHeight: 1.55,
                      color: "#5b6678",
                    }}
                  >
                    {factsOf(preview)?.about}
                  </p>
                </div>
                <div className="gbp-side">
                  <div>
                    <div
                      style={{
                        fontFamily: HEAD,
                        fontWeight: 800,
                        fontSize: 26,
                        color: "#081129",
                      }}
                    >
                      {factsOf(preview)?.text}
                    </div>
                    <div style={{ fontSize: 12, color: "#081129" }}>
                      {factsOf(preview)?.label}
                    </div>
                    {isSoldOut(factsOf(preview)?.id) && (
                      <SoldOutNotice className="mt-1" />
                    )}
                    <div
                      style={{ fontSize: 12, color: "#5b6678", marginTop: 2 }}
                    >
                      {factsOf(preview)?.measures}
                    </div>
                  </div>
                  <div
                    className="gbp-cta"
                    style={{
                      marginTop: 12,
                      fontFamily: HEAD,
                      fontWeight: 700,
                      fontSize: 12,
                      letterSpacing: ".04em",
                      color: "var(--color-brand-turquoise-text)",
                      textTransform: "uppercase",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Click to view ›
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label="Previous kit"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-brand-navy bg-white text-brand-navy transition-colors hover:bg-brand-navy hover:text-white"
          >
            <ChevronLeft aria-hidden="true" className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => step(1)}
            aria-label="Next kit"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-brand-navy bg-white text-brand-navy transition-colors hover:bg-brand-navy hover:text-white"
          >
            <ChevronRight aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 w-[640px] max-w-full px-2 text-center">
          <p className="type-body m-0 font-heading text-brand-navy/80 tracking-normal">
            Home kits and clinic tests from one of the providers we compare, in
            A to Z order. Open a kit for its price and what it measures.
          </p>
          <div
            style={{
              display: "flex",
              gap: 12,
              justifyContent: "center",
              marginTop: 22,
              flexWrap: "wrap",
            }}
          >
            <Link
              to={PROVIDER_HREF}
              className="inline-flex min-h-11 items-center rounded-full border border-brand-navy bg-brand-turquoise px-6 font-heading text-sm font-bold text-brand-navy shadow-md transition-colors hover:bg-brand-pink hover:text-white"
            >
              See all {providerName} tests
            </Link>
          </div>
        </div>
      </section>

      {selKit && (
        <DetailDialog
          onClose={closeKit}
          returnFocusTo={opener}
          className="max-w-[560px] border-2 border-brand-turquoise"
        >
          <button
            type="button"
            onClick={closeKit}
            aria-label="Close"
            className="absolute right-4 top-4 z-[3] inline-flex h-11 w-11 items-center justify-center rounded-full border border-brand-navy bg-brand-navy/5 text-brand-navy"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
          <div
            style={{
              display: "flex",
              gap: 26,
              alignItems: "center",
              padding: "34px 36px 24px",
              background: "linear-gradient(180deg,#f4f9fb 0%,#ffffff 100%)",
            }}
          >
            <div
              style={{
                flex: "none",
                width: 140,
                height: 189,
                borderRadius: 18,
                overflow: "hidden",
                boxShadow:
                  "0 16px 34px -16px rgba(8,17,41,.45),0 0 0 1px rgba(8,17,41,.05)",
              }}
            >
              <KitFace
                name={selKit.name}
                sample={selKit.sample!}
                accent={selKit.accent}
                texture={faceTexture}
              />
            </div>
            <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
              <div
                style={{
                  fontFamily: HEAD,
                  fontWeight: 700,
                  fontSize: 12,
                  letterSpacing: ".16em",
                  textTransform: "uppercase",
                  color: "var(--color-brand-turquoise-text)",
                }}
              >
                {selKit.provider}
              </div>
              <DialogTitle className="type-card-title mt-1 text-brand-navy tracking-normal">
                {selKit.name}
              </DialogTitle>
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  gap: 10,
                  marginTop: 12,
                }}
              >
                <span
                  style={{
                    fontFamily: HEAD,
                    fontWeight: 800,
                    fontSize: factsOf(selKit) ? 30 : 18,
                    color: "#081129",
                  }}
                >
                  {factsOf(selKit)?.text ?? "Price not loaded"}
                </span>
                <span style={{ fontSize: 13, color: "#5b6678" }}>
                  {factsOf(selKit)?.label}
                </span>
              </div>
              {(factsOf(selKit)?.others ?? []).map((line) => (
                <div key={line} style={{ fontSize: 13, color: "#5b6678" }}>
                  {line}
                </div>
              ))}
              {isSoldOut(factsOf(selKit)?.id) && (
                <SoldOutNotice className="mt-2" />
              )}
            </div>
          </div>
          <div style={{ padding: "8px 36px 0" }}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              {[factsOf(selKit)?.measures, factsOf(selKit)?.turnaround]
                .filter(Boolean)
                .map((c, i) => (
                  <span
                    key={i}
                    style={{
                      fontFamily: HEAD,
                      fontWeight: 600,
                      fontSize: 12,
                      color: "#0b6b78",
                      background: "#e3f4f7",
                      borderRadius: 999,
                      padding: "7px 14px",
                    }}
                  >
                    {c}
                  </span>
                ))}
            </div>
            <p
              style={{
                margin: "18px 0 0",
                fontSize: 15,
                lineHeight: 1.65,
                color: "#4a5563",
              }}
            >
              {factsOf(selKit)?.about}
            </p>
          </div>
          <div
            style={{
              display: "flex",
              gap: 12,
              padding: "24px 36px 30px",
              flexWrap: "wrap",
            }}
          >
            <Link
              to={compareHrefFor(selKit)}
              onClick={closeKit}
              style={{
                flex: "1 1 180px",
                minWidth: 0,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                textDecoration: "none",
                fontFamily: HEAD,
                fontWeight: 700,
                fontSize: 15,
                padding: 15,
                borderRadius: 14,
                border: "1px solid var(--color-brand-navy)",
                background: "#22c0d4",
                color: "#081129",
                cursor: "pointer",
                boxShadow: "0 12px 26px -12px rgba(34,192,212,.8)",
                whiteSpace: "nowrap",
              }}
            >
              Compare similar tests
            </Link>
            <button
              type="button"
              onClick={closeKit}
              style={{
                flexShrink: 0,
                fontFamily: HEAD,
                fontWeight: 700,
                fontSize: 15,
                padding: "15px 22px",
                borderRadius: 14,
                border: "1px solid var(--color-brand-navy)",
                background: "#fff",
                color: "#081129",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              Back
            </button>
          </div>
        </DetailDialog>
      )}
    </div>
  );
}
