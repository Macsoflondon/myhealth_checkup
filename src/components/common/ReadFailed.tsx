import { Button } from "@/components/ui/button";

/** What a visitor sees when a read failed: that it did, and another try. */
export function ReadFailed({
  message,
  busy,
  onRetry,
}: {
  message: string;
  /** True while another try is on its way. */
  busy: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="py-12 text-center text-slate-700">
      <p role="alert" className="text-base font-semibold">
        {message}
      </p>
      <Button
        type="button"
        variant="outline"
        className="mt-4"
        disabled={busy}
        onClick={onRetry}
      >
        Try again
      </Button>
    </div>
  );
}
