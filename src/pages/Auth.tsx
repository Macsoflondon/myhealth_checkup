import { useState, useEffect } from "react";
import { Link, useNavigate, useSearchParams } from "@/lib/router-compat";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/components/ui/sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import { PasswordStrengthIndicator } from "@/components/auth/PasswordStrengthIndicator";
import { validatePassword, validateEmail } from "@/lib/passwordValidation";
import { AlertCircle, Lock } from "lucide-react";
import { useAccountLockout } from "@/hooks/useAccountLockout";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { MfaStepUp } from "@/components/auth/MfaStepUp";
import { getAalStatus } from "@/lib/mfa";
import { Helmet } from "react-helmet-async";
import { SIGN_IN_ONLY, loadAuthSettings } from "@/lib/auth-settings";

const Auth = () => {
  const { user, isLoading } = useAuth();
  const {
    isLocked,
    remainingTimeFormatted,
    attemptsRemaining,
    recordFailedAttempt,
    recordSuccessfulLogin,
    canAttemptLogin,
  } = useAccountLockout();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [loading, setLoading] = useState(false);
  const [signUpRequested, setIsSignUp] = useState(false);
  // What the sign-in server currently accepts. Sign-in only until it answers.
  const [authSettings, setAuthSettings] = useState(SIGN_IN_ONLY);
  const [signupClosed, setSignupClosed] = useState(false);
  const signupEnabled = authSettings.signupEnabled && !signupClosed;
  const isSignUp = signUpRequested && signupEnabled;
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [pendingStepUp, setPendingStepUp] = useState(false);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  // Validate ?next= is a same-origin relative path before honouring it.
  const rawNext = searchParams.get("next") ?? "";
  const nextPath =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "";
  const afterAuthTarget = nextPath || "/health-dashboard";
  const passwordStrength = validatePassword(password);

  useEffect(() => {
    let active = true;
    void loadAuthSettings().then((settings) => {
      if (active) setAuthSettings(settings);
    });
    return () => {
      active = false;
    };
  }, []);

  // Clear any stale lockout data and load saved email on mount
  useEffect(() => {
    // Clear lockout counter so previous failed attempts don't block login
    try {
      localStorage.removeItem("login_attempts");
    } catch {
      /* storage unavailable */
    }
    recordSuccessfulLogin(); // resets lockout state in the hook

    const savedEmail = localStorage.getItem("rememberedEmail");
    if (savedEmail) {
      setEmail(savedEmail);
      setRememberMe(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError("");

    if (!email) {
      setEmailError("Email is required");
      return;
    }
    if (!validateEmail(email)) {
      setEmailError("Please enter a valid email address");
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      if (error) {
        toast.error(error.message || "Failed to send reset email");
        return;
      }

      toast.success("Password reset email sent! Please check your inbox.");
      setIsForgotPassword(false);
    } catch (error) {
      toast.error("An unexpected error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Redirect authenticated users to the requested `next` target or the dashboard.
  useEffect(() => {
    if (!isLoading && user) {
      navigate(afterAuthTarget);
    }
  }, [user, isLoading, navigate, afterAuthTarget]);
  const validateForm = (): boolean => {
    let isValid = true;

    // Reset errors
    setEmailError("");
    setPasswordError("");

    // Email validation
    if (!email) {
      setEmailError("Email is required");
      isValid = false;
    } else if (!validateEmail(email)) {
      setEmailError("Please enter a valid email address");
      isValid = false;
    }

    // Password validation
    if (!password) {
      setPasswordError("Password is required");
      isValid = false;
    } else if (isSignUp && !passwordStrength.isValid) {
      setPasswordError("Password does not meet security requirements");
      isValid = false;
    } else if (!isSignUp && password.length < 6) {
      setPasswordError("Password must be at least 6 characters");
      isValid = false;
    }

    // Name validation for sign up
    if (isSignUp) {
      if (!firstName.trim()) {
        toast.error("First name is required");
        isValid = false;
      }
      if (!lastName.trim()) {
        toast.error("Last name is required");
        isValid = false;
      }
    }
    return isValid;
  };
  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();

    // Check if account is locked (brute-force protection)
    if (!isSignUp && !canAttemptLogin()) {
      toast.error(
        `Account temporarily locked. Try again in ${remainingTimeFormatted}.`,
      );
      return;
    }

    if (!validateForm()) {
      return;
    }
    setLoading(true);
    try {
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              first_name: firstName.trim(),
              last_name: lastName.trim(),
            },
            emailRedirectTo: `${window.location.origin}${afterAuthTarget}`,
          },
        });
        if (error) {
          // Handle specific auth errors
          if (error.code === "signup_disabled") {
            // The owner closed sign-up after this page loaded.
            toast.error(
              "New accounts are closed. Accounts are by invitation only.",
            );
            setSignupClosed(true);
            setIsSignUp(false);
          } else if (error.message.includes("User already registered")) {
            toast.error(
              "An account with this email already exists. Try signing in instead.",
            );
          } else if (error.message.includes("Password should be at least")) {
            toast.error("Password must be at least 6 characters long");
          } else if (error.message.includes("Invalid email")) {
            toast.error("Please enter a valid email address");
          } else {
            toast.error(error.message || "Sign up failed");
          }
          return;
        }
        toast.success(
          "Sign up successful! Please check your email for verification.",
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) {
          // Local lockout only: server-side limits are Supabase Auth's own,
          // which count real failed sign-ins rather than caller-reported ones.
          const { isNowLocked, attemptsRemaining: remaining } =
            recordFailedAttempt();

          // Handle specific auth errors
          if (error.message.includes("Invalid login credentials")) {
            if (isNowLocked) {
              toast.error(
                "Too many failed attempts. Account locked for 15 minutes.",
              );
            } else {
              toast.error(
                `Invalid email or password. ${remaining} attempt${remaining !== 1 ? "s" : ""} remaining.`,
              );
            }
          } else if (error.message.includes("Email not confirmed")) {
            toast.error("Please confirm your email address before signing in.");
          } else {
            toast.error(error.message || "Sign in failed");
          }
          return;
        }

        // Record successful login (resets lockout counter)
        recordSuccessfulLogin();

        // Handle Remember Me
        if (rememberMe) {
          localStorage.setItem("rememberedEmail", email);
        } else {
          localStorage.removeItem("rememberedEmail");
        }

        // MFA step-up: if the account has TOTP enrolled, stay on this page
        // and prompt for the 6-digit code before completing the sign-in.
        const aal = await getAalStatus();
        if (aal.stepUpRequired) {
          setPendingStepUp(true);
          return;
        }

        toast.success("Logged in successfully!");
        navigate(afterAuthTarget);
      }
    } catch (error) {
      toast.error("An unexpected error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };
  // MFA step-up view — shown after a correct password when TOTP is enrolled.
  if (pendingStepUp) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-grow flex items-center justify-center py-12 px-4 bg-[#081129]">
          <div className="max-w-md w-full">
            <MfaStepUp
              title="One more step to sign in"
              description="Two-step verification is switched on for this account. Enter the 6-digit code from your authenticator app to finish signing in."
              onVerified={() => {
                setPendingStepUp(false);
                toast.success("Logged in successfully!");
                navigate(afterAuthTarget);
              }}
              onCancel={async () => {
                await supabase.auth.signOut();
                setPendingStepUp(false);
              }}
            />
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  // Forgot password view
  if (isForgotPassword) {
    return (
      <div className="min-h-screen flex flex-col">
        <Header />
        <main className="flex-grow flex items-center justify-center py-12 px-4 text-primary bg-tertiary">
          <div className="max-w-md w-full">
            <h2 className="type-section-title text-center mb-6 text-[#22c0d4]">
              Reset password
            </h2>

            <p className="text-sm text-[#081129] text-center mb-6">
              Enter your email address and we'll send you a link to reset your
              password.
            </p>

            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setEmailError("");
                  }}
                  placeholder="Enter your email"
                  required
                  disabled={loading}
                  className={emailError ? "border-destructive" : ""}
                />
                {emailError && (
                  <Alert variant="destructive" className="py-2">
                    <AlertCircle className="h-4 w-4" />
                    <AlertDescription className="text-sm">
                      {emailError}
                    </AlertDescription>
                  </Alert>
                )}
              </div>

              <Button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 bg-[#22c0d4] text-[#e70d69] text-base rounded drop-shadow-md font-medium"
              >
                {loading ? "Sending..." : "Send reset link"}
              </Button>

              <div className="text-center mt-4">
                <button
                  type="button"
                  onClick={() => setIsForgotPassword(false)}
                  className="hover:underline text-center text-base text-white font-medium"
                >
                  Back to sign in
                </button>
              </div>
            </form>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <title>Sign in | YourHealth Checkup</title>
        <meta
          name="description"
          content="Sign in to your YourHealth Checkup account."
        />
        <link rel="canonical" href="https://myhealthcheckup.co.uk/auth" />
        <meta name="robots" content="noindex, follow" />
        <meta property="og:title" content="Sign in | YourHealth Checkup" />
        <meta
          property="og:description"
          content="Sign in to your YourHealth Checkup account."
        />
        <meta property="og:url" content="https://myhealthcheckup.co.uk/auth" />
        <meta property="og:type" content="website" />
      </Helmet>
      <Header />
      <main className="flex-grow flex items-center justify-center py-12 px-4 text-primary bg-tertiary">
        <div className="max-w-md w-full">
          <h2 className="type-section-title text-center mb-6 text-primary">
            {isSignUp ? "Create an account" : "Sign in"}
          </h2>

          {/* Account Lockout Warning */}
          {!isSignUp && isLocked && (
            <Alert variant="destructive" className="mb-4">
              <Lock className="h-4 w-4" />
              <AlertDescription>
                Account temporarily locked due to too many failed attempts.
                Please try again in {remainingTimeFormatted}.
              </AlertDescription>
            </Alert>
          )}

          {/* Low attempts warning */}
          {!isSignUp &&
            !isLocked &&
            attemptsRemaining <= 2 &&
            attemptsRemaining > 0 && (
              <Alert className="mb-4 border-amber-500 bg-amber-50">
                <AlertCircle className="h-4 w-4 text-amber-600" />
                <AlertDescription className="text-amber-800">
                  Warning: {attemptsRemaining} login attempt
                  {attemptsRemaining !== 1 ? "s" : ""} remaining before
                  temporary lockout.
                </AlertDescription>
              </Alert>
            )}

          <form onSubmit={handleAuth} className="space-y-4">
            {isSignUp && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="firstName">First Name</Label>
                  <Input
                    id="firstName"
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Enter your first name"
                    required={isSignUp}
                    disabled={loading}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input
                    id="lastName"
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Enter your last name"
                    required={isSignUp}
                    disabled={loading}
                  />
                </div>
              </>
            )}

            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setEmailError("");
                }}
                placeholder="Enter your email"
                required
                disabled={loading}
                className={emailError ? "border-destructive" : ""}
              />
              {emailError && (
                <Alert variant="destructive" className="py-2">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription className="text-sm">
                    {emailError}
                  </AlertDescription>
                </Alert>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <Label htmlFor="password">
                  Password{" "}
                  {isSignUp && (
                    <span className="text-xs text-muted-foreground">
                      (minimum 8 characters)
                    </span>
                  )}
                </Label>
                {!isSignUp && (
                  <button
                    type="button"
                    onClick={() => setIsForgotPassword(true)}
                    className="text-sm text-[#22c0d4] hover:underline font-medium"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setPasswordError("");
                }}
                placeholder={
                  isSignUp ? "Create a strong password" : "Enter your password"
                }
                required
                disabled={loading}
                className={passwordError ? "border-destructive" : ""}
                minLength={isSignUp ? 8 : 6}
              />
              {isSignUp && password && (
                <PasswordStrengthIndicator
                  strength={passwordStrength}
                  password={password}
                />
              )}
              {passwordError && (
                <Alert variant="destructive" className="py-2">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription className="text-sm">
                    {passwordError}
                  </AlertDescription>
                </Alert>
              )}
            </div>

            {!isSignUp && (
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="rememberMe"
                  checked={rememberMe}
                  onCheckedChange={(checked) => setRememberMe(checked === true)}
                  disabled={loading}
                />
                <Label
                  htmlFor="rememberMe"
                  className="text-sm font-normal text-white cursor-pointer"
                >
                  Remember me
                </Label>
              </div>
            )}

            <Button
              type="submit"
              disabled={loading || (!isSignUp && isLocked)}
              className="w-full flex items-center justify-center gap-2 bg-[#22c0d4] text-[#e70d69] text-base rounded drop-shadow-md font-medium"
            >
              {loading ? "Processing..." : isSignUp ? "Sign up" : "Sign in"}
            </Button>

            {authSettings.googleEnabled && (
              <>
                <div className="relative my-4">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t border-muted" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-tertiary px-2 text-white">
                      Or continue with
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <GoogleSignInButton
                    mode={isSignUp ? "signup" : "signin"}
                    disabled={loading || (!isSignUp && isLocked)}
                    onLoading={setLoading}
                    nextPath={nextPath}
                  />
                </div>
              </>
            )}

            {signupEnabled ? (
              <div className="text-center mt-2">
                <button
                  type="button"
                  onClick={() => setIsSignUp(!isSignUp)}
                  className="hover:underline text-center text-base font-medium !text-white"
                >
                  {isSignUp
                    ? "Already have an account? Sign in"
                    : "Don't have an account? Sign up"}
                </button>
              </div>
            ) : (
              <p className="text-center text-sm font-normal text-white mt-2">
                Accounts are by invitation only. You can{" "}
                <Link
                  to="/compare"
                  className="text-[#22c0d4] hover:underline font-medium"
                >
                  compare tests
                </Link>{" "}
                without an account.
              </p>
            )}

            {/* Subtle admin access */}
            {!isSignUp && (
              <div className="mt-1 flex items-center justify-center gap-3 pt-2 border-t border-white/20">
                <button
                  type="button"
                  onClick={() => navigate("/control")}
                  className="text-xs text-white/90 hover:text-white hover:underline transition-colors"
                >
                  Crux Control
                </button>
              </div>
            )}
          </form>
        </div>
      </main>
      <Footer />
    </div>
  );
};
export default Auth;
