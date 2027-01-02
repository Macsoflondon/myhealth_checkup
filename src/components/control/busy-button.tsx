import {
  useEffect,
  useState,
  type ComponentProps,
  type MouseEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A button that can wait without dropping the keyboard. A button the browser
 * disables while it holds the focus sends the keyboard to the top of the page,
 * so this one is `disabled` only while it does not hold it, and refuses a press
 * in every other case. What a press started is announced.
 */
export function BusyButton({
  busy = false,
  busyText = "Loading",
  disabled = false,
  className,
  onClick,
  onFocus,
  onBlur,
  ...button
}: ComponentProps<typeof Button> & {
  /** What this button started is still running. */
  busy?: boolean;
  /** What a screen reader says while it runs. */
  busyText?: string;
}) {
  const [focused, setFocused] = useState(false);
  // Figures also refresh by themselves. Only a press is announced.
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!busy) return;
    return () => setPressed(false);
  }, [busy]);
  const refused = busy || disabled;
  const native = disabled && !busy && !focused;
  return (
    <>
      <Button
        {...button}
        disabled={native}
        aria-disabled={(refused && !native) || undefined}
        className={cn(
          className,
          refused && "pointer-events-none cursor-default opacity-50",
        )}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        onClick={(event: MouseEvent<HTMLButtonElement>) => {
          // Also keeps a submit button from sending its form again.
          if (refused) return event.preventDefault();
          setPressed(true);
          onClick?.(event);
        }}
      />
      <span aria-live="polite" className="sr-only">
        {busy && pressed ? busyText : ""}
      </span>
    </>
  );
}
