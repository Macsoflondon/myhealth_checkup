// The one rule for "is this account active", shared by every function that
// acts for an account with the service key, which row-level security never sees.

// Kept loose so clients from either supabase-js build fit; full structural
// checks against the client's generics exceed TypeScript's depth limit.
interface ServiceReader {
  from(table: string): unknown;
}

interface ProfileQuery {
  select(columns: string): {
    eq(
      column: string,
      value: string,
    ): {
      maybeSingle(): PromiseLike<{
        data: { account_status?: string | null } | null;
        error: unknown;
      }>;
    };
  };
}

/**
 * False for a suspended or deleted account. A user with no profile row, or no
 * status, counts as active. Throws when the lookup fails, so callers refuse.
 */
export async function isActiveAccount(
  service: ServiceReader,
  userId: string,
): Promise<boolean> {
  const { data, error } = await (service.from("user_profiles") as ProfileQuery)
    .select("account_status")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  const status = data?.account_status;
  return status == null || status === "active";
}
