import { cn } from "@/lib/utils";

/**
 * What happens to the words typed into an AI tool, shown beside the input.
 * Keep it in step with "AI tools" on the privacy page. The link opens a new
 * tab, so nobody loses what they have typed.
 */
export function AiNotice({
  id,
  className,
}: {
  id?: string;
  className?: string;
}) {
  return (
    <p id={id} className={cn("text-xs text-brand-navy/70", className)}>
      Your answers go to an AI service (Claude, made by Anthropic) through
      Lovable, which helps to choose the tests. Please do not type your name,
      address, contact details or anything else that identifies you.{" "}
      <a
        href="/privacy-policy#ai-tools"
        target="_blank"
        rel="noopener"
        className="underline underline-offset-2"
      >
        How we use AI (opens in a new tab)
      </a>
    </p>
  );
}
