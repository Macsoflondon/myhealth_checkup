import { useEffect, useState } from "react";
import { useNavigate } from "@/lib/router-compat";
import { useAuth } from "@/context/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useAdminMFA } from "@/hooks/useAdminMFA";
import { Loader2 } from "lucide-react";
import {
  AccessCheckFailed,
  AdminMFAGuard,
} from "@/components/admin/AdminMFAGuard";
import { createSessionCache } from "@/lib/admin/session-cache";
import { logger } from "@/lib/logger";

/**
 * Cached role verification, keyed by `userId:role`, for one session. Without this every admin
 * route mount re-queried `user_roles`; a slow/never-settling query left the
 * guard stuck on "Verifying access...", which reads as the entire admin app
 * freezing after a heavy page (e.g. the encryption audit) has run.
 */
const ROLE_QUERY_TIMEOUT_MS = 10_000;
const roleCache = createSessionCache<true>(5 * 60 * 1000);

const ROLE_CHECK_FAILED =
  "Your admin role could not be read. Check your connection and try again.";

interface AdminRouteProps {
  children: React.ReactNode;
  requiredRole?: "admin" | "moderator";
}

/**
 * AdminRoute - Server-side verified admin access control with MFA enforcement
 *
 * Defence-in-depth:
 * 1. Server-side `has_role()` RPC verifies the role.
 * 2. For admins, MFA enrolment + verification (AAL2) is required before any
 *    admin content renders. This is mandatory under Cyber Essentials Plus v3.3.
 * 3. Loading and error states never reveal admin UI structure.
 * 4. A check that failed says so and offers to try again. Only an answer of
 *    "no" sends the person away.
 */
export const AdminRoute = ({
  children,
  requiredRole = "admin",
}: AdminRouteProps) => {
  const { user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const cacheKey = user ? `${user.id}:${requiredRole}` : null;
  const cacheFresh = cacheKey ? roleCache.get(cacheKey) === true : false;
  const [isVerifying, setIsVerifying] = useState(!cacheFresh);
  // The account and role that passed, so it never covers another account.
  const [authorizedKey, setAuthorizedKey] = useState(
    cacheFresh ? cacheKey : null,
  );
  const isAuthorized = cacheKey !== null && authorizedKey === cacheKey;
  const [roleError, setRoleError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The client hands out a new user object whenever it refreshes the session.
  // Only another account needs another check.
  const userId = user?.id;

  // MFA gate (only meaningful for admins; moderators are not currently MFA-gated).
  const enforceMFA = requiredRole === "admin";
  const mfa = useAdminMFA();

  useEffect(() => {
    let cancelled = false;

    const verifyAdminAccess = async () => {
      if (authLoading) return;

      if (!userId) {
        navigate("/admin/login");
        return;
      }

      const key = `${userId}:${requiredRole}`;
      if (roleCache.get(key)) {
        roleCache.set(key, true);
        setAuthorizedKey(key);
        setIsVerifying(false);
        return;
      }

      // Never let a wedged network call hold the admin UI hostage.
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("Role verification timed out")),
          ROLE_QUERY_TIMEOUT_MS,
        ),
      );

      try {
        const { data: roleRow, error } = await Promise.race([
          supabase
            .from("user_roles")
            .select("role")
            .eq("user_id", userId)
            .eq("role", requiredRole)
            .maybeSingle(),
          timeout,
        ]);

        if (cancelled) return;

        if (error) {
          logger.error("Error verifying admin role:", error);
          setRoleError(ROLE_CHECK_FAILED);
          return;
        }

        if (!roleRow) {
          logger.warn("Unauthorized admin access attempt:", {
            userId,
            requiredRole,
          });
          navigate("/");
          return;
        }

        roleCache.set(key, true);
        setRoleError(null);
        setAuthorizedKey(key);
      } catch (error) {
        if (cancelled) return;
        logger.error("Admin verification failed:", error);
        setRoleError(ROLE_CHECK_FAILED);
      } finally {
        if (!cancelled) setIsVerifying(false);
      }
    };

    verifyAdminAccess();
    return () => {
      cancelled = true;
    };
  }, [userId, authLoading, navigate, requiredRole, attempt]);

  if (authLoading || isVerifying || (enforceMFA && mfa.isLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div role="status" className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
          <p className="mt-4 text-muted-foreground">Verifying access...</p>
        </div>
      </div>
    );
  }

  if (!isAuthorized)
    return roleError ? (
      <AccessCheckFailed
        reason={roleError}
        onRetry={() => {
          setRoleError(null);
          setIsVerifying(true);
          setAttempt((count) => count + 1);
        }}
      />
    ) : null;

  if (enforceMFA) {
    return (
      <AdminMFAGuard
        isVerified={mfa.isVerified}
        needsMFASetup={mfa.needsMFASetup}
        needsMFAVerification={mfa.needsMFAVerification}
        isLoading={mfa.isLoading}
        error={mfa.error}
        onMFAComplete={mfa.checkMFAStatus}
      >
        {children}
      </AdminMFAGuard>
    );
  }

  return <>{children}</>;
};
