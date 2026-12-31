import { ArrowRight, ChevronDown, Star } from "lucide-react";
import {
  moreNavigationSections,
  primaryNavigationItems,
} from "@/components/header/NavigationItems";
import {
  CATEGORY_MENU_ICONS as ICONS,
  MENU_TURQUOISE as TURQUOISE,
} from "@/components/header/menuIcons";
import { CategoryPillDropdown } from "@/components/layout/CategoryPillDropdown";
import { displayLabel } from "@/lib/display-label";
import { Link } from "@/lib/router-compat";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const SHORT_NAMES: Record<string, string> = {
  "Most popular tests": "Most popular",
  "At Home Test Kits": "Home tests",
};

/**
 * Desktop-only category pill row (restored 03/11/2026 at the owner's request).
 * The menu drawer remains the full navigation at every width.
 */
export function DesktopCategoryToolbar() {
  return (
    <nav
      aria-label="Browse by category"
      className="hidden lg:flex w-full overflow-x-auto bg-white px-3 py-1.5 [scrollbar-width:none]"
      data-testid="browse-by-category-bar"
    >
      <div className="mx-auto flex w-max flex-nowrap items-center gap-x-0 2xl:gap-x-3">
        <span className="mr-2 inline-flex shrink-0 items-center gap-1.5 border-r border-brand-turquoise/30 pr-3 font-heading text-[13px] font-semibold text-brand-navy xl:text-[14px] 2xl:text-[16px]">
          Compare
          <ArrowRight
            aria-hidden="true"
            className="h-4 w-4 text-brand-turquoise"
          />
        </span>
        {primaryNavigationItems
          .filter((item) => item.name in ICONS && item.name !== "How it works")
          .map((item) => {
            const { Icon, color } = ICONS[item.name] ?? {
              Icon: Star,
              color: TURQUOISE,
            };
            return (
              <div key={item.name} className="shrink-0">
                <CategoryPillDropdown
                  item={item}
                  color={color}
                  Icon={Icon}
                  compact
                  dense
                  displayName={
                    SHORT_NAMES[item.name] ?? displayLabel(item.name)
                  }
                />
              </div>
            );
          })}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="ml-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 font-heading text-[13px] font-bold text-brand-navy transition-colors hover:bg-brand-pink/10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-turquoise xl:text-[14px] 2xl:text-[16px]"
            >
              More
              <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={12}
            aria-label="More navigation"
            className="z-[10000] grid max-h-[var(--radix-dropdown-menu-content-available-height)] w-[520px] max-w-[calc(100vw-24px)] grid-cols-2 gap-2 overflow-y-auto rounded-2xl border-brand-turquoise/30 bg-white p-3 text-brand-navy shadow-lg"
          >
            {moreNavigationSections.map((section) => (
              <DropdownMenuGroup key={section.title}>
                <DropdownMenuLabel className="px-3 py-2 font-heading text-sm font-bold text-brand-navy">
                  {section.title}
                </DropdownMenuLabel>
                {section.items.map((item) => (
                  <DropdownMenuItem
                    key={item.path}
                    asChild
                    className="min-h-11 rounded-xl px-3 py-2 font-heading text-sm font-medium focus:bg-brand-turquoise/10 focus:text-brand-navy"
                  >
                    <Link to={item.path}>{displayLabel(item.name)}</Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  );
}
