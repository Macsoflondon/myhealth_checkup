import { useEffect, useRef, useState } from "react";
import { displayLabel } from "@/lib/display-label";
import { createPortal } from "react-dom";
import { Link, useLocation } from "@/lib/router-compat";
import { ChevronDown } from "lucide-react";
import type { PrimaryNavItem } from "@/components/header/NavigationItems";
import { wellnessCategoryVisuals } from "@/components/layout/wellness-category-visuals";

const PINK = "#e70d69";
const NAVY = "#081129";

interface Props {
  item: PrimaryNavItem;
  color: string;
  Icon: React.ComponentType<{
    className?: string;
    style?: React.CSSProperties;
    strokeWidth?: number;
  }>;
  compact: boolean;
  displayName?: string;
  /** Tighter padding/gaps used by the straddling toolbar so the full row fits one line. */
  dense?: boolean;
}

/**
 * Category slot inside the floating toolbar dock. Clicking navigates to the
 * parent category; hover/focus reveals the subcategory panel.
 *
 * The panel is `position: fixed` and portalled to the body so the dock's
 * horizontal scroll can never clip it.
 */
export function CategoryPillDropdown({
  item,
  color,
  Icon,
  compact,
  displayName,
  dense = false,
}: Props) {
  const location = useLocation();
  const currentUrl = location.pathname + location.search;
  const hasDropdown = Boolean(item.hasDropdown && item.dropdownItems?.length);

  const wrapRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<number | null>(null);
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(
    null,
  );

  const isActiveParent = currentUrl === item.path;

  const subItems = (item.dropdownItems ?? []).filter(
    (s) => !/^view all/i.test(s.name),
  );
  const viewAll = (item.dropdownItems ?? []).find((s) =>
    /^view all/i.test(s.name),
  );
  const twoColumn = subItems.length > 5;
  const visualGrid =
    subItems.length > 0 &&
    subItems.every((s) => Boolean(wellnessCategoryVisuals[s.path]));
  const panelWidth = visualGrid ? 940 : twoColumn ? 460 : 280;

  const measure = () => {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setAnchor({ left: r.left, top: r.bottom + 12 });
  };

  const openNow = () => {
    if (!hasDropdown) return;
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    measure();
    setOpen(true);
  };

  const scheduleClose = () => {
    if (closeTimer.current) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setOpen(false), 120);
  };

  // Close on route change / Escape / scroll / resize.
  useEffect(() => setOpen(false), [location.key]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onScrollOrResize = () => measure();
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open]);

  const highlighted = isActiveParent || open;

  return (
    <div
      ref={wrapRef}
      className="relative shrink-0"
      onMouseEnter={openNow}
      onMouseLeave={scheduleClose}
      onFocus={openNow}
      onBlur={scheduleClose}
    >
      <Link
        to={item.path}
        data-testid="category-pill"
        data-category={item.name}
        aria-current={isActiveParent ? "page" : undefined}
        aria-haspopup={hasDropdown ? "menu" : undefined}
        aria-expanded={hasDropdown ? open : undefined}
        className={`group inline-flex items-center rounded-full no-underline transition-colors duration-200 shrink-0 ${
          dense
            ? "gap-1 px-1 py-2 2xl:px-2"
            : "gap-0.5 px-1 py-2 2xl:gap-1 2xl:px-2 2xl:py-2.5"
        } ${compact ? "sm:py-2.5" : "sm:py-2.5"} ${
          highlighted ? "" : "hover:bg-brand-pink/10"
        }`}
        style={
          highlighted
            ? {
                backgroundColor: isActiveParent
                  ? `${PINK}14`
                  : "rgba(34,192,212,0.12)",
              }
            : undefined
        }
      >
        <Icon
          className={`${dense ? "hidden 2xl:block w-[15px] h-[15px] shrink-0" : "w-[14px] h-[14px] shrink-0 2xl:w-[17px] 2xl:h-[17px]"} group-hover:!text-brand-pink`}
          style={{ color: isActiveParent ? PINK : color }}
          strokeWidth={2}
        />
        <span
          className={`font-[Montserrat] whitespace-nowrap group-hover:!text-brand-pink ${
            highlighted ? "font-bold" : "font-bold"
          } ${
            dense
              ? "text-[13px] xl:text-[14px] 2xl:text-[16px] tracking-[-0.01em]"
              : "text-xs sm:text-[12px] tracking-[-0.02em] 2xl:text-sm 2xl:tracking-normal"
          }`}

          style={{
            color: isActiveParent ? PINK : open ? "#127f8e" : "#081129",
          }}
        >
          {displayName ?? displayLabel(item.name)}
        </span>

        {hasDropdown && (
          <ChevronDown
            className={`text-[#081129]/45 transition-transform duration-300 shrink-0 ${dense ? "hidden 2xl:block w-[12px] h-[12px]" : "w-[12px] h-[12px] 2xl:w-[14px] 2xl:h-[14px]"} group-hover:text-brand-pink ${open ? "rotate-180" : ""}`}
          />
        )}
      </Link>

      {open &&
        anchor &&
        hasDropdown &&
        createPortal(
          <div
            role="menu"
            aria-label={`${displayLabel(item.name)} subcategories`}
            onMouseEnter={openNow}
            onMouseLeave={scheduleClose}
            style={{
              position: "fixed",
              left: Math.max(
                12,
                Math.min(anchor.left, window.innerWidth - panelWidth - 12),
              ),
              top: anchor.top,
              zIndex: 9999,
              width: panelWidth,
            }}
            className="overflow-hidden rounded-2xl border border-black/10 bg-white shadow-[0_24px_60px_rgba(8,17,41,0.22)] animate-in fade-in-0 slide-in-from-top-1 duration-150"
          >
            {visualGrid ? (
              <ul className="grid grid-cols-5 gap-2.5 p-3">
                {subItems.map((sub) => {
                  const v = wellnessCategoryVisuals[sub.path];
                  if (!v) return null;
                  const active = currentUrl === sub.path;
                  return (
                    <li key={sub.path + sub.name}>
                      <Link
                        to={sub.path}
                        role="menuitem"
                        aria-label={`${v.title} tests`}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setOpen(false)}
                        className={`group/card flex h-full flex-col overflow-hidden rounded-2xl bg-white p-1.5 no-underline ring-1 transition-shadow ${
                          active
                            ? "ring-2 ring-brand-pink"
                            : "ring-black/10 hover:ring-2 hover:ring-brand-turquoise"
                        }`}
                      >
                        <span className="relative block aspect-[3/4] overflow-hidden rounded-xl">
                          <img
                            src={v.image}
                            alt=""
                            width={420}
                            height={560}
                            loading="lazy"
                            className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover/card:scale-105"
                          />
                        </span>
                        <span className="px-1.5 pt-2 font-[Montserrat] text-[15px] font-semibold leading-tight text-brand-navy">
                          {v.title}
                        </span>
                        <span
                          aria-hidden="true"
                          className="flex flex-wrap gap-1 px-1 pb-1 pt-1.5"
                        >
                          {v.biomarkers.map((b) => (
                            <span
                              key={b}
                              className="inline-flex items-center gap-1 rounded-full border border-brand-turquoise/40 bg-white px-2 py-0.5 font-[Montserrat] text-xs font-medium text-brand-navy"
                            >
                              <span className="h-1 w-1 rounded-[1px] bg-brand-turquoise" />
                              {b}
                            </span>
                          ))}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <ul
                className={`p-2.5 gap-0.5 ${twoColumn ? "grid grid-cols-2" : "flex flex-col"}`}
              >
                {subItems.map((sub) => {
                  const active = currentUrl === sub.path;
                  return (
                    <li key={sub.path + sub.name}>
                      <Link
                        to={sub.path}
                        role="menuitem"
                        aria-current={active ? "page" : undefined}
                        onClick={() => setOpen(false)}
                        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium font-[Montserrat] no-underline transition-colors ${
                          active
                            ? "text-[#e70d69]"
                            : "text-[#081129] hover:bg-white"
                        }`}
                        style={
                          active ? { backgroundColor: `${PINK}14` } : undefined
                        }
                      >
                        <span
                          className="w-7 h-7 rounded-lg inline-flex items-center justify-center shrink-0"
                          style={{
                            background: active ? `${PINK}1f` : `${color}1f`,
                          }}
                        >
                          <Icon
                            className="w-3.5 h-3.5"
                            style={{ color: active ? PINK : color }}
                            strokeWidth={2}
                          />
                        </span>
                        <span className="truncate">
                          {displayLabel(sub.name)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="flex items-center justify-between gap-3 border-t border-[#081129]/[0.07] bg-white px-4 py-3">
              <span
                className="text-xs font-bold uppercase tracking-[0.18em]"
                style={{ color: `${NAVY}66` }}
              >
                {displayLabel(item.name)}
              </span>
              {viewAll && (
                <Link
                  to={viewAll.path}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className="text-xs font-bold font-[Montserrat] no-underline hover:underline whitespace-nowrap"
                  style={{ color: PINK }}
                >
                  {displayLabel(viewAll.name)}
                </Link>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
