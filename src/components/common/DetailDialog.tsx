import { useRef, type ReactNode, type RefObject } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Dialog, DialogPortal } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface DetailDialogProps {
  onClose: () => void;
  children: ReactNode;
  /** Gets the focus back when the element that opened the dialog cannot. */
  returnFocusTo?: RefObject<HTMLElement | null>;
  className?: string;
}

/**
 * The one dialog behind a test card and a kit on the home page wheel. Mount it
 * to open it. Radix keeps the focus inside, hides the page behind it, closes
 * on Escape and locks the page's scroll. Name it with a `DialogTitle` inside.
 *
 * It sits above the sticky category toolbar (z-1000) and the mobile menu chip
 * (z-1200), and inside `public-accessibility`, because a portal leaves the
 * page's own accessibility boundary.
 */
export function DetailDialog({
  onClose,
  children,
  returnFocusTo,
  className,
}: DetailDialogProps) {
  // Radix gives the focus back to a trigger. There is none here, so keep the
  // element that had it when the dialog opened.
  const openedFrom = useRef<HTMLElement | null>(null);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogPortal>
        <DialogPrimitive.Overlay className="public-accessibility fixed inset-0 z-[2000] flex items-center justify-center bg-brand-navy/70 p-4">
          <DialogPrimitive.Content
            aria-describedby={undefined}
            aria-modal="true"
            onOpenAutoFocus={() => {
              const active = document.activeElement;
              openedFrom.current =
                active instanceof HTMLElement && active !== document.body
                  ? active
                  : null;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const from = openedFrom.current;
              const target = from?.isConnected ? from : returnFocusTo?.current;
              target?.focus({ preventScroll: true });
            }}
            className={cn(
              "relative max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white shadow-[0_24px_60px_rgba(8,17,41,0.3)]",
              className,
            )}
          >
            {children}
          </DialogPrimitive.Content>
        </DialogPrimitive.Overlay>
      </DialogPortal>
    </Dialog>
  );
}
