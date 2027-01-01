import { useRef, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Button,
  buttonVariants,
  type ButtonProps,
} from "@/components/ui/button";

interface ConfirmButtonProps extends Omit<ButtonProps, "onClick" | "title"> {
  /** The question, for example "Add 2 tests to the live catalogue?". */
  title: string;
  /** What will change, in one or two sentences or a short list. */
  description: ReactNode;
  confirmLabel: string;
  /**
   * The action is running: the button does nothing and shows a spinner. It is
   * not `disabled`, because a disabled button cannot hold the keyboard focus
   * that comes back to it when the dialog closes. `disabled` waits until the
   * action is done, for the same reason.
   */
  pending?: boolean;
  icon?: ReactNode;
  destructive?: boolean;
  onConfirm: () => void;
}

/**
 * A button that says what it will do, and does it only on a second press. Use
 * it for every Crux Control action that writes live data, sends an email or
 * starts a job.
 */
export function ConfirmButton({
  title,
  description,
  confirmLabel,
  pending = false,
  disabled = false,
  icon,
  destructive = false,
  onConfirm,
  className,
  children,
  ...button
}: ConfirmButtonProps) {
  const [open, setOpen] = useState(false);
  // The dialog stays on screen while it closes, so a double press would
  // confirm twice before `pending` can switch the button off.
  const confirmed = useRef(false);
  return (
    <>
      <Button
        type="button"
        {...button}
        disabled={disabled && !pending}
        aria-disabled={pending || undefined}
        className={cn(className, pending && "pointer-events-none opacity-50")}
        onClick={() => {
          if (pending) return;
          confirmed.current = false;
          setOpen(true);
        }}
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : icon}
        {children}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent className="max-h-[85vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-left">{description}</div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={
                destructive
                  ? buttonVariants({ variant: "destructive" })
                  : undefined
              }
              onClick={() => {
                if (confirmed.current) return;
                confirmed.current = true;
                onConfirm();
              }}
            >
              {confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
