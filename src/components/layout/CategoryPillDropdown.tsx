import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { FocusEvent, KeyboardEvent } from "react";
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
  const panelRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const pendingEntry = useRef<"first" | "last" | null>(null);
  // True from a press on the panel until the pointer is released. Safari does
  // not focus a link on click, so the press blurs the trigger with nowhere to
  // go; closing then would remove the link before its click arrives.
  const pressingPanel = useRef(false);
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
    closeTimer.current = window.setTimeout(() => {
      if (
        !panelRef.current?.contains(document.activeElement) &&
        !wrapRef.current?.contains(document.activeElement)
      )
        setOpen(false);
    }, 120);
  };

  const menuLinks = () =>
    Array.from(
      panelRef.current?.querySelectorAll<HTMLAnchorElement>(
        '[role="menuitem"]',
      ) ?? [],
    );
  const leaveMenu = useCallback(() => {
    wrapRef.current
      ?.querySelector<HTMLAnchorElement>('[data-testid="category-pill"]')
      ?.focus();
    setOpen(false);
  }, []);
  const onBlur = (event: FocusEvent) => {
    const next = event.relatedTarget;
    if (
      next instanceof Node &&
      (wrapRef.current?.contains(next) || panelRef.current?.contains(next))
    )
      return;
    if (pressingPanel.current) return;
    setOpen(false);
  };
  const enterMenu = (event: KeyboardEvent<HTMLAnchorElement>) => {
    if (!hasDropdown) return;
    // Arrows enter the menu. Tab leaves it closed and moves on, so crossing
    // the toolbar takes one stop per category.
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const edge = event.key === "ArrowUp" ? "last" : "first";
      if (open && panelRef.current) {
        const links = menuLinks();
        (edge === "last" ? links.at(-1) : links[0])?.focus();
      } else {
        pendingEntry.current = edge;
        openNow();
      }
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };
  const navigateMenu = (event: KeyboardEvent<HTMLDivElement>) => {
    const links = menuLinks();
    const index = links.findIndex((link) => link === document.activeElement);
    if (index < 0) return;
    const direction =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0;
    if (direction || event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const next =
        event.key === "Home"
          ? 0
          : event.key === "End"
            ? links.length - 1
            : (index + direction + links.length) % links.length;
      links[next]?.focus();
    } else if (event.key === "Tab") {
      // Tab leaves the menu from any item: back to its trigger, or on to
      // the stop after it.
      event.preventDefault();
      if (event.shiftKey) leaveMenu();
      else {
        // The portal sits at the end of body; exit beside its trigger, not there.
        const trigger = wrapRef.current?.querySelector(
          '[data-testid="category-pill"]',
        );
        const stops = Array.from(
          document.querySelectorAll<HTMLElement>(
            "a[href], button, input, select, textarea, [tabindex]",
          ),
        ).filter(
          (node) =>
            node.tabIndex >= 0 &&
            !node.hasAttribute("disabled") &&
            node.getClientRects().length > 0 &&
            !panelRef.current?.contains(node),
        );
        setOpen(false);
        stops[stops.findIndex((node) => node === trigger) + 1]?.focus();
      }
    }
  };

  useEffect(() => {
    if (!open || !pendingEntry.current) return;
    const links = menuLinks();
    (pendingEntry.current === "last" ? links.at(-1) : links[0])?.focus();
    pendingEntry.current = null;
  }, [open]);
  useEffect(
    () => () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    },
    [],
  );

  // Close on route change / Escape; keep the anchor aligned on scroll / resize.
  useEffect(() => setOpen(false), [location.key]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        (panelRef.current?.contains(e.target as Node) ||
          wrapRef.current?.contains(e.target as Node))
      ) {
        e.preventDefault();
        leaveMenu();
      }
    };
    const onScrollOrResize = () => measure();
    const onRelease = () => {
      pressingPanel.current = false;
    };
    window.addEventListener("pointerup", onRelease);
    window.addEventListener("pointercancel", onRelease);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      pressingPanel.current = false;
      window.removeEventListener("pointerup", onRelease);
      window.removeEventListener("pointercancel", onRelease);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open, leaveMenu]);

  const highlighted = isActiveParent || open;

  return (
    <div
      ref={wrapRef}
      className="relative shrink-0"
      onMouseEnter={openNow}
      onMouseLeave={scheduleClose}
      onFocus={openNow}
      onBlur={onBlur}
    >
      <Link
        to={item.path}
        data-testid="category-pill"
        data-category={item.name}
        aria-current={isActiveParent ? "page" : undefined}
        aria-haspopup={hasDropdown ? "menu" : undefined}
        aria-expanded={hasDropdown ? open : undefined}
        aria-controls={hasDropdown && open ? menuId : undefined}
        onKeyDown={enterMenu}
        className={`group inline-flex items-center rounded-full no-underline transition-colors duration-200 shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-turquoise ${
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
            ref={panelRef}
            id={menuId}
            role="menu"
            onKeyDown={navigateMenu}
            onFocus={openNow}
            onBlur={onBlur}
            onPointerDown={() => {
              pressingPanel.current = true;
            }}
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
            className="overflow-hidden rounded-2xl border border-black/10 bg-white shadow-[0_24px_60px_rgba(8,17,41,0.22)] animate-in fade-in-0 slide-in-from-top-1 duration-150 [&_a:focus-visible]:outline-hidden [&_a:focus-visible]:ring-2 [&_a:focus-visible]:ring-inset [&_a:focus-visible]:ring-brand-turquoise"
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
