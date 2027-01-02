import { COMMISSION } from "@/lib/affiliate/commission-disclosure";
import { cn } from "@/lib/utils";

export function AffiliateCommissionNote({ className }: { className?: string }) {
  return (
    <p
      className={cn(
        "text-[13px] leading-snug text-muted-foreground",
        className,
      )}
    >
      {COMMISSION.note}
    </p>
  );
}
