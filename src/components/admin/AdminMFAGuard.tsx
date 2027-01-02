import { useState } from "react";
import { useNavigate } from "@/lib/router-compat";
import { supabase } from "@/integrations/supabase/client";
import { BusyButton } from "@/components/control/busy-button";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Shield,
  ShieldCheck,
  Loader2,
  Smartphone,
  Key,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";

interface AdminMFAGuardProps {
  children: React.ReactNode;
  isVerified: boolean;
  needsMFASetup: boolean;
  needsMFAVerification: boolean;
  isLoading: boolean;
  /** Why the last check has no answer, or null. */
  error: string | null;
  onMFAComplete: () => void | Promise<void>;
}

/** A check that failed is not a refusal: it says why and can be repeated. */
export const AccessCheckFailed = ({
  reason,
  onRetry,
}: {
  reason: string;
  onRetry: () => void;
}) => (
  <div className="container mx-auto px-4 py-8 max-w-lg">
    <Alert variant="destructive">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>Your access could not be checked</AlertTitle>
      <AlertDescription>{reason}</AlertDescription>
    </Alert>
    <Button onClick={onRetry} className="mt-4">
      Try again
    </Button>
  </div>
);

export const AdminMFAGuard = ({
  children,
  isVerified,
  needsMFASetup,
  needsMFAVerification,
  isLoading,
  error,
  onMFAComplete,
}: AdminMFAGuardProps) => {
  const navigate = useNavigate();
  const [setupStep, setSetupStep] = useState<"initial" | "qr" | "verify">(
    "initial",
  );
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [verifyCode, setVerifyCode] = useState("");
  const [isEnrolling, setIsEnrolling] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);

  const handleStartEnrollment = async () => {
    try {
      setIsEnrolling(true);

      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Authenticator App",
      });

      if (error) {
        toast.error("Failed to start MFA enrollment: " + error.message);
        return;
      }

      if (data) {
        setQrCode(data.totp.qr_code);
        setSecret(data.totp.secret);
        setFactorId(data.id);
        setSetupStep("qr");
      }
    } catch (err) {
      console.error("Enrollment error:", err);
      toast.error("Failed to start MFA enrollment");
    } finally {
      setIsEnrolling(false);
    }
  };

  const handleVerifyAndEnroll = async () => {
    if (!factorId || verifyCode.length !== 6) {
      toast.error("Please enter a valid 6-digit code");
      return;
    }

    try {
      setIsVerifying(true);

      // First, verify the enrollment
      const { data: challengeData, error: challengeError } =
        await supabase.auth.mfa.challenge({
          factorId,
        });

      if (challengeError) {
        toast.error("Challenge failed: " + challengeError.message);
        return;
      }

      const { data: verifyData, error: verifyError } =
        await supabase.auth.mfa.verify({
          factorId,
          challengeId: challengeData.id,
          code: verifyCode,
        });

      if (verifyError) {
        toast.error("Verification failed: " + verifyError.message);
        return;
      }

      if (verifyData?.access_token && verifyData?.refresh_token) {
        await supabase.auth.setSession({
          access_token: verifyData.access_token,
          refresh_token: verifyData.refresh_token,
        });
      }

      toast.success("MFA enabled successfully!");
      setVerifyCode("");
      await onMFAComplete();
    } catch (err) {
      console.error("Verification error:", err);
      toast.error("Failed to verify MFA code");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleVerifyExisting = async () => {
    if (verifyCode.length !== 6) {
      toast.error("Please enter a valid 6-digit code");
      return;
    }

    try {
      setIsVerifying(true);

      // Get the factors list
      const { data: factorsData, error: factorsError } =
        await supabase.auth.mfa.listFactors();

      if (factorsError || !factorsData?.totp?.length) {
        toast.error("No MFA factors found");
        return;
      }

      const verifiedFactor = factorsData.totp.find(
        (f) => f.status === "verified",
      );
      if (!verifiedFactor) {
        toast.error("No verified MFA factor found");
        return;
      }

      // Create a challenge
      const { data: challengeData, error: challengeError } =
        await supabase.auth.mfa.challenge({
          factorId: verifiedFactor.id,
        });

      if (challengeError) {
        toast.error("Challenge failed: " + challengeError.message);
        return;
      }

      // Verify the challenge
      const { data: verifyData, error: verifyError } =
        await supabase.auth.mfa.verify({
          factorId: verifiedFactor.id,
          challengeId: challengeData.id,
          code: verifyCode,
        });

      if (verifyError) {
        toast.error("Invalid code: " + verifyError.message);
        return;
      }

      if (verifyData?.access_token && verifyData?.refresh_token) {
        await supabase.auth.setSession({
          access_token: verifyData.access_token,
          refresh_token: verifyData.refresh_token,
        });
      }

      toast.success("MFA verified successfully!");
      setVerifyCode("");
      await onMFAComplete();
    } catch (err) {
      console.error("Verification error:", err);
      toast.error("Failed to verify MFA code");
    } finally {
      setIsVerifying(false);
    }
  };

  if (isLoading) {
    return (
      <div
        role="status"
        className="flex items-center justify-center min-h-[400px]"
      >
        <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden />
        <span className="sr-only">Checking your admin access</span>
      </div>
    );
  }

  if (isVerified) {
    return <>{children}</>;
  }

  if (error) {
    return (
      <AccessCheckFailed reason={error} onRetry={() => void onMFAComplete()} />
    );
  }

  if (needsMFASetup) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-lg">
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto mb-4 w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center">
              <Shield className="h-8 w-8 text-amber-600" />
            </div>
            <CardTitle>MFA required for admin access</CardTitle>
            <CardDescription>
              Multi-factor authentication is required for all admin operations
              to protect sensitive data.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {setupStep === "initial" && (
              <>
                <Alert>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Security Requirement</AlertTitle>
                  <AlertDescription>
                    As an admin, you must set up two-factor authentication using
                    an authenticator app like Google Authenticator, Authy, or
                    1Password.
                  </AlertDescription>
                </Alert>
                <BusyButton
                  onClick={handleStartEnrollment}
                  className="w-full"
                  busy={isEnrolling}
                  busyText="Setting up"
                >
                  {isEnrolling ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Setting up...
                    </>
                  ) : (
                    <>
                      <Smartphone className="mr-2 h-4 w-4" />
                      Set Up Authenticator App
                    </>
                  )}
                </BusyButton>
              </>
            )}

            {setupStep === "qr" && qrCode && (
              <>
                <div className="text-center space-y-4">
                  <p className="text-sm text-muted-foreground">
                    Scan this QR code with your authenticator app:
                  </p>
                  <div className="flex justify-center">
                    <img
                      width={192}
                      height={192}
                      src={qrCode}
                      alt="MFA QR Code"
                      className="w-48 h-48 border rounded-lg"
                    />
                  </div>
                  {secret && (
                    <div className="text-xs text-muted-foreground">
                      <p>Or enter this code manually:</p>
                      <code className="block mt-1 p-2 bg-muted rounded text-xs break-all">
                        {secret}
                      </code>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="verifyCode">
                    Enter the 6-digit code from your app:
                  </Label>
                  <Input
                    id="verifyCode"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    placeholder="000000"
                    value={verifyCode}
                    onChange={(e) =>
                      setVerifyCode(e.target.value.replace(/\D/g, ""))
                    }
                    className="text-center text-2xl tracking-widest"
                  />
                </div>
                <BusyButton
                  onClick={handleVerifyAndEnroll}
                  className="w-full"
                  busy={isVerifying}
                  busyText="Checking the code"
                  disabled={verifyCode.length !== 6}
                >
                  {isVerifying ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Verifying...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="mr-2 h-4 w-4" />
                      Verify & Enable MFA
                    </>
                  )}
                </BusyButton>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  if (needsMFAVerification) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-lg">
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto mb-4 w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
              <Key className="h-8 w-8 text-primary" />
            </div>
            <CardTitle>Verify your identity</CardTitle>
            <CardDescription>
              Enter your authenticator code to access admin features.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="mfaCode">6-digit authenticator code:</Label>
              <Input
                id="mfaCode"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={6}
                placeholder="000000"
                value={verifyCode}
                onChange={(e) =>
                  setVerifyCode(e.target.value.replace(/\D/g, ""))
                }
                className="text-center text-2xl tracking-widest"
                autoFocus
              />
            </div>
            <BusyButton
              onClick={handleVerifyExisting}
              className="w-full"
              busy={isVerifying}
              busyText="Checking the code"
              disabled={verifyCode.length !== 6}
            >
              {isVerifying ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                <>
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  Verify
                </>
              )}
            </BusyButton>
          </CardContent>
        </Card>
      </div>
    );
  }

  // The check answered, and the account is not an admin.
  return (
    <div className="container mx-auto px-4 py-8 max-w-lg">
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>Access Denied</AlertTitle>
        <AlertDescription>
          You don't have permission to access this page.
        </AlertDescription>
      </Alert>
      <Button onClick={() => navigate("/")} className="mt-4">
        Return Home
      </Button>
    </div>
  );
};
