import { useState } from "react";
import { recorded } from "@/api/supabase/auditTrail.api";
import { errorText } from "@/lib/admin/read-error";
import { edgeInvoke } from "@/lib/edgeInvoke";
import { ConfirmButton } from "@/components/control/confirm-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "@/components/ui/sonner";
import { KeyRound } from "lucide-react";

type IssueResponse = {
  success?: boolean;
  error?: string;
  token?: string;
  expiresInMinutes?: number;
};

/**
 * Lets a signed-in administrator mint a short-lived, single-use recovery token
 * for another existing administrator who has lost access to their account.
 * The token replaces the previous long-lived shared recovery secret.
 */
export const AdminRecoveryTokenPanel = () => {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [issuedToken, setIssuedToken] = useState<string | null>(null);
  const [expiresInMinutes, setExpiresInMinutes] = useState<number | null>(null);

  const handleIssue = async () => {
    setLoading(true);
    setIssuedToken(null);
    try {
      const data = await recorded(
        // The token's row names no address: whose account it was for is in
        // the protected call log, by id.
        "recovery_token_sent",
        "Another admin's account",
        async () => {
          const answer = await edgeInvoke<IssueResponse>("admin-recovery", {
            action: "issue",
            email,
          });
          if (!answer?.success)
            throw new Error(answer?.error ?? "The server gave no reason.");
          return answer;
        },
      );
      setIssuedToken(email);
      setExpiresInMinutes(data.expiresInMinutes ?? 15);
      toast.success("Recovery token emailed to the administrator.");
    } catch (error) {
      toast.error("No recovery token was sent", {
        description: errorText(error),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="h-4 w-4" />
          Issue admin recovery token
        </CardTitle>
        <CardDescription>
          Emails a single-use token to the administrator's registered address so
          they can regain access. Tokens expire quickly and never grant new
          privileges.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form
          onSubmit={(event) => event.preventDefault()}
          className="space-y-3"
        >
          <div className="space-y-2">
            <Label htmlFor="recovery-target-email">Administrator email</Label>
            <Input
              id="recovery-target-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading}
              autoComplete="off"
            />
          </div>
          <ConfirmButton
            pending={loading}
            disabled={!email}
            title="Email a recovery token?"
            description={`This emails a single-use token to ${email}. Whoever opens it can get back into that admin account.`}
            confirmLabel="Email token"
            onConfirm={() => void handleIssue()}
          >
            Email token
          </ConfirmButton>
        </form>

        {issuedToken && (
          <Alert>
            <AlertDescription className="text-sm">
              A token was sent to {issuedToken}. It expires in{" "}
              {expiresInMinutes} minutes and works a single time.
            </AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
};
