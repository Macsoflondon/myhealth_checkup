import { useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmButton } from "@/components/control/confirm-button";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  ShieldCheck,
  ShieldAlert,
  ShieldQuestion,
  RefreshCw,
  ExternalLink,
} from "lucide-react";
import { recorded } from "@/api/supabase/auditTrail.api";
import { edgeInvoke } from "@/lib/edgeInvoke";
import { errorText } from "@/lib/admin/read-error";
import { useToast } from "@/hooks/use-toast";
import { formatDateTimeYear } from "@/lib/os/format";

type Status = "enabled" | "disabled" | "unknown";

interface ProbeResult {
  status: Status;
  detail: string;
  checked_at: string;
}

const SUPABASE_AUTH_SETTINGS_URL =
  "https://supabase.com/dashboard/project/clvuioagsgfadynuvodj/auth/providers";

export const LeakedPasswordProtectionStatus = () => {
  const { toast } = useToast();
  const [result, setResult] = useState<ProbeResult | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  const runCheck = async () => {
    setIsChecking(true);
    try {
      const data = await recorded(
        "leaked_password_tested",
        "Sign-in service",
        () => edgeInvoke<ProbeResult>("check-leaked-password-protection"),
      );
      if (!data) throw new Error("Empty response");
      setResult(data);

      toast({
        title: "Check complete",
        description: data.detail,
        variant: data.status === "enabled" ? "default" : "destructive",
      });
    } catch (err) {
      const message = errorText(err);
      toast({
        title: "Check failed",
        description: message,
        variant: "destructive",
      });
      setResult({
        status: "unknown",
        detail: message,
        checked_at: new Date().toISOString(),
      });
    } finally {
      setIsChecking(false);
    }
  };

  const renderBadge = () => {
    if (!result) {
      return <Badge variant="outline">Not checked</Badge>;
    }
    switch (result.status) {
      case "enabled":
        return (
          <Badge className="bg-primary/10 text-primary border-primary/30">
            <ShieldCheck className="h-3 w-3 mr-1" /> Enabled
          </Badge>
        );
      case "disabled":
        return (
          <Badge variant="destructive">
            <ShieldAlert className="h-3 w-3 mr-1" /> Disabled
          </Badge>
        );
      default:
        return (
          <Badge variant="outline">
            <ShieldQuestion className="h-3 w-3 mr-1" /> Unknown
          </Badge>
        );
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <ShieldCheck className="h-5 w-5" />
              Leaked Password Protection
            </CardTitle>
            <CardDescription className="mt-1">
              Cyber Essentials Plus requires Supabase Auth to reject passwords
              found in known data breaches (HIBP).
            </CardDescription>
          </div>
          {renderBadge()}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {result && (
          <Alert
            variant={result.status === "disabled" ? "destructive" : "default"}
          >
            <AlertDescription className="text-sm">
              {result.detail}
              <div className="text-xs text-muted-foreground mt-1">
                Last checked: {formatDateTimeYear(result.checked_at)}
              </div>
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap gap-2">
          <ConfirmButton
            size="sm"
            icon={<RefreshCw aria-hidden />}
            pending={isChecking}
            title="Test leaked password protection?"
            description="This tries to create a test account with a leaked password, then deletes the account. No email is sent."
            confirmLabel="Test it"
            onConfirm={() => void runCheck()}
          >
            {result ? "Test again" : "Test it"}
          </ConfirmButton>
          <Button asChild variant="outline" size="sm">
            <a
              href={SUPABASE_AUTH_SETTINGS_URL}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open Supabase setting
              <ExternalLink className="h-4 w-4 ml-2" />
            </a>
          </Button>
        </div>

        <p className="text-xs text-muted-foreground">
          The probe creates a throwaway user through the admin API with a known
          leaked password. Supabase blocks it when protection is on. If the user
          is created, protection is off and the user is deleted straight away.
        </p>
      </CardContent>
    </Card>
  );
};
