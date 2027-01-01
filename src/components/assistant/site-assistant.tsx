import { lazy, Suspense, useState } from "react";
import assistantMark from "@/assets/assistant/assistant-mark-96.webp";
import { cn } from "@/lib/utils";
import { useHideOnScrollDown } from "@/hooks/use-hide-on-scroll-down";

// The chat panel pulls in the AI SDK and markdown renderer, so it loads only
// when the visitor opens the assistant.
const ChatPanel = lazy(() =>
  import("./site-assistant-panel").then((m) => ({ default: m.ChatPanel })),
);

/**
 * Floating site assistant, available on every page.
 *
 * The launcher sits above the FloatingNavDock on the right edge. That dock is
 * fixed at bottom-4 right-3 (bottom-6 right-6 from sm) and is a single 32/36px
 * button on the homepage, but a Top + Home + Back stack elsewhere, so the space
 * it needs underneath differs by route and the launcher must never sit on it.
 */
// The launcher sits beside the dock (to its left) at the same baseline, so it
// only needs one row of page-bottom clearance at every width.
// Both stand on the comparison tray while it is open: the launcher covered the
// tray's Compare button.
export const LAUNCHER_POSITION =
  "bottom-[calc(1rem+var(--compare-tray-h,0px))] right-[64px] sm:bottom-[calc(1.5rem+var(--compare-tray-h,0px))] sm:right-[76px]";
/**
 * Page-end clearance so the last links and fields scroll clear of the launcher.
 * A variable, because styles.css sets the body's padding for the tray as well,
 * and that rule beats a padding class.
 */
export const LAUNCHER_PAGE_CLEARANCE =
  "[--launcher-h:84px] sm:[--launcher-h:100px]";

export const SiteAssistant = () => {
  const [open, setOpen] = useState(false);
  // On phones the launcher steps aside while the visitor scrolls down, so it
  // never sits over content they are moving past.
  const scrollingDown = useHideOnScrollDown();

  return (
    <>
      {open && (
        <Suspense fallback={null}>
          <ChatPanel onClose={() => setOpen(false)} />
        </Suspense>
      )}
      <div
        className={cn(
          "fixed z-[60] flex items-center gap-2 transition-all duration-200",
          LAUNCHER_POSITION,
          scrollingDown &&
            !open &&
            "pointer-events-none translate-y-4 opacity-0",
          open && "hidden sm:flex",
        )}
      >
        <span className="relative hidden items-center gap-1.5 rounded-xl sm:flex bg-brand-navy px-3 py-1.5 shadow-md">
          <span
            className="size-1.5 shrink-0 animate-pulse rounded-full bg-brand-turquoise"
            aria-hidden="true"
          />
          <span className="font-heading text-xs font-semibold whitespace-nowrap text-white">
            AI assistant chat
          </span>
          <span
            className="absolute -right-1 top-1/2 size-2 -translate-y-1/2 rotate-45 bg-brand-navy"
            aria-hidden="true"
          />
        </span>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={
            open ? "Close AI assistant chat" : "Open AI assistant chat"
          }
          aria-expanded={open}
          className="flex size-14 shrink-0 items-center justify-center rounded-full border-2 border-brand-turquoise bg-white/90 shadow-md backdrop-blur-xs transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-turquoise focus-visible:ring-offset-2 sm:size-16"
        >
          <img
            src={assistantMark}
            alt=""
            width={36}
            height={36}
            // Decorative launcher icon: low priority so React does not emit a
            // <link rel="preload"> for it ahead of the stylesheet and hero.
            fetchPriority="low"
            decoding="async"
            className="size-9 sm:size-11"
          />
        </button>
      </div>
    </>
  );
};
