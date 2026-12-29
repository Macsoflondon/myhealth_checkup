/** The part of the auth middleware's context the admin check reads. */
interface AdminContext {
  claims: Record<string, unknown>;
  userId: string;
  supabase: {
    rpc: (
      name: "has_role",
      args: { _user_id: string; _role: "admin" },
    ) => PromiseLike<{ data: unknown; error: unknown }>;
  };
}

/**
 * Admin role and a two-step sign-in, checked on the server. Every admin server
 * function calls it before it reads or writes anything.
 */
export async function requireAdminMfa(input: unknown): Promise<void> {
  const context = input as AdminContext;
  if (context.claims["aal"] !== "aal2") throw new Error("Unauthorized");
  const { data: isAdmin, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || isAdmin !== true) throw new Error("Unauthorized");
}
