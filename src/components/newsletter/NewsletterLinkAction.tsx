import { useEffect, useState } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { refusalSentence } from "@/lib/function-refusal";

export type NewsletterAction = "confirm" | "unsubscribe";

/**
 * What each link in a newsletter email does, in the page's words. The link
 * carries its token after "#", which a browser never sends to a server, so
 * the page is the same for everyone and the token reaches no log.
 */
const COPY: Record<
  NewsletterAction,
  {
    token: RegExp;
    ask: string;
    button: string;
    working: string;
    done: string;
    /** The link has the wrong shape or no token at all. */
    incomplete: string;
    /** The function answered that this token does nothing (410 or 404). */
    spent: string;
    failed: string;
  }
> = {
  confirm: {
    token: /^[0-9a-f]{64}$/,
    ask: "Press the button to get our emails about new tests and providers.",
    button: "Confirm subscription",
    working: "Confirming",
    done: "You are subscribed. You can unsubscribe at any time with the link in our emails.",
    incomplete:
      "This link is not complete. Open the link in our email again, or sign up again at the foot of this page.",
    spent:
      "This link has expired or has already been used. If you have confirmed already, you need do nothing. If not, sign up again at the foot of this page. Only the newest link works.",
    failed: "We could not confirm your subscription. Please try again.",
  },
  unsubscribe: {
    token: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    ask: "Press the button to stop our emails about new tests and providers.",
    button: "Unsubscribe",
    working: "Unsubscribing",
    done: "You are unsubscribed. We will not send you these emails unless you sign up again.",
    incomplete:
      "This link is not complete. Open the link in our email again, or email support@myhealthcheckup.co.uk and we will remove you.",
    spent:
      "We could not find this subscription. Please email support@myhealthcheckup.co.uk and we will remove you.",
    failed:
      "We could not unsubscribe you. Please try again or email support@myhealthcheckup.co.uk.",
  },
};

type State =
  /** Before the browser has read the link: what the server renders. */
  | { step: "reading" }
  | { step: "incomplete" }
  | { step: "ready" | "working"; token: string }
  | { step: "done" }
  /** Refused for good: pressing again cannot help. */
  | { step: "spent"; message: string }
  /** Failed this time: the button stays. */
  | { step: "failed"; token: string; message: string };

/** The token after "#token=" in the address, or "" when there is none. */
export function tokenFromHash(hash: string): string {
  return new URLSearchParams(hash.replace(/^#/, "")).get("token")?.trim() ?? "";
}

export function NewsletterLinkAction({ action }: { action: NewsletterAction }) {
  const copy = COPY[action];
  const [state, setState] = useState<State>({ step: "reading" });

  // The address is read after the page is on screen, never during render:
  // the server has no address bar, and the first browser render must match
  // what the server sent.
  useEffect(() => {
    const token = tokenFromHash(window.location.hash);
    setState(
      COPY[action].token.test(token)
        ? { step: "ready", token }
        : { step: "incomplete" },
    );
  }, [action]);

  const press = async (token: string) => {
    setState({ step: "working", token });
    try {
      const { data, error } = await supabase.functions.invoke<{
        ok?: boolean;
      }>("newsletter-subscribe", { body: { action, token } });
      if (!error && data?.ok === true) return setState({ step: "done" });
      const status =
        error instanceof FunctionsHttpError ? error.context.status : 0;
      // 410 and 404: this token does nothing, now or later. 400: its shape
      // was refused.
      if (status === 410 || status === 404 || status === 400)
        return setState({ step: "spent", message: copy.spent });
      setState({
        step: "failed",
        token,
        // The function's own sentence, such as "Too many requests".
        message: error
          ? await refusalSentence(error, copy.failed)
          : copy.failed,
      });
    } catch {
      setState({ step: "failed", token, message: copy.failed });
    }
  };

  if (state.step === "done")
    return (
      <p role="status" className="text-base text-brand-navy">
        {copy.done}
      </p>
    );
  if (state.step === "incomplete" || state.step === "spent")
    return (
      <p role="alert" className="text-base text-brand-navy">
        {state.step === "spent" ? state.message : copy.incomplete}
      </p>
    );

  const token = state.step === "reading" ? null : state.token;
  return (
    <div className="space-y-4">
      <p className="text-base text-brand-navy">{copy.ask}</p>
      <Button
        type="button"
        disabled={token === null || state.step === "working"}
        onClick={() => token !== null && void press(token)}
      >
        {state.step === "working" ? (
          <>
            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
            {copy.working}
          </>
        ) : (
          copy.button
        )}
      </Button>
      {state.step === "failed" && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
    </div>
  );
}
