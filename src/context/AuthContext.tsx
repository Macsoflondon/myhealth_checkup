import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  ReactNode,
} from "react";
import { Session, User } from "@supabase/supabase-js";
import { UserPreferencesService } from "@/services/UserPreferencesService";
import { supabase } from "@/integrations/supabase/client";

type AuthContextType = {
  session: Session | null;
  user: User | null;
  /** True until we know who is signed in and whether they owe a second step. */
  isLoading: boolean;
  /** True when the user has a verified TOTP factor and their session is only aal1. */
  mfaStepUpRequired: boolean;
  /** Re-check the current AAL / MFA state after a step-up. */
  refreshMfaState: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isSessionLoading, setIsSessionLoading] = useState(true);
  // Whose second step has been checked. A page shown before that check would
  // send its reads ahead of the code screen. Kept by account, so a renewed
  // token does not send a member back to the loading screen.
  const [mfaCheckedFor, setMfaCheckedFor] = useState<string | null>(null);
  const lastUserId = useRef<string | null>(null);
  const [mfaStepUpRequired, setMfaStepUpRequired] = useState(false);

  const evaluateMfa = useCallback(async (activeSession: Session | null) => {
    if (!activeSession?.user) {
      setMfaStepUpRequired(false);
      setMfaCheckedFor(null);
      return;
    }
    try {
      const { data: aal } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      const stepUp = aal?.currentLevel === "aal1" && aal?.nextLevel === "aal2";
      setMfaStepUpRequired(!!stepUp);
    } catch {
      setMfaStepUpRequired(false);
    } finally {
      setMfaCheckedFor(activeSession.user.id);
    }
  }, []);

  useEffect(() => {
    // Set up auth state listener FIRST
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, s) => {
      // However the sign-out came about: a button, the idle limit, another
      // tab or an expired session. What this browser kept for the account
      // goes with it.
      if (event === "SIGNED_OUT" && lastUserId.current)
        UserPreferencesService.clearUserData(lastUserId.current);
      lastUserId.current = s?.user.id ?? null;
      if (!s) setMfaCheckedFor(null);
      setSession(s);
      setUser(s?.user ?? null);
      setIsSessionLoading(false);
      // Defer to avoid recursive calls inside the listener.
      setTimeout(() => {
        evaluateMfa(s);
      }, 0);
    });

    // THEN check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      lastUserId.current = session?.user.id ?? null;
      setSession(session);
      setUser(session?.user ?? null);
      setIsSessionLoading(false);
      evaluateMfa(session);
    });

    return () => subscription.unsubscribe();
  }, [evaluateMfa]);

  const refreshMfaState = useCallback(async () => {
    await evaluateMfa(session);
  }, [evaluateMfa, session]);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const isLoading = isSessionLoading || (!!user && mfaCheckedFor !== user.id);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        isLoading,
        mfaStepUpRequired,
        refreshMfaState,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};
