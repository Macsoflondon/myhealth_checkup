import { cn } from "@/lib/utils";
import { SOLD_OUT_LABEL } from "@/lib/stock";

/** Shown in place of a booking link when the provider has sold a test out. */
export function SoldOutNotice({ className }: { className?: string }) {
  return (
    <span
      data-testid="sold-out-notice"
      className={cn(
        "inline-flex items-center justify-center rounded-full border border-slate-300 bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700",
        className,
      )}
    >
      {SOLD_OUT_LABEL}
    </span>
  );
}
