// A fake Supabase for admin-access tests: answers the auth, role and profile
// lookups for one caller, records every other request, and never uses the
// network.

export const SERVICE_KEY = "service-key-for-tests";
export const USER_ID = "11111111-1111-4111-8111-111111111111";

export const userToken = (aal: string) =>
  `e30.${btoa(JSON.stringify({ role: "authenticated", aal }))}.signature`;

export interface Caller {
  status?: "active" | "suspended" | "deleted";
  isAdmin?: boolean;
  profileLookupFails?: boolean;
}

export async function withFakeSupabase(
  caller: Caller,
  run: (workRequests: string[]) => Promise<void>,
  extraEnv: Record<string, string | null> = {},
  respond: (url: URL, method: string) => Response | null = () => null,
) {
  const { status = "active", isAdmin = true } = caller;
  const work: string[] = [];
  const env: Record<string, string | null> = {
    SUPABASE_URL: "https://database.test",
    SUPABASE_ANON_KEY: "anon-key-for-tests",
    SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
    ...extraEnv,
  };
  const previous = Object.keys(env).map(
    (name) => [name, Deno.env.get(name)] as const,
  );
  const apply = (name: string, value: string | null | undefined) =>
    value == null ? Deno.env.delete(name) : Deno.env.set(name, value);
  Object.entries(env).forEach(([name, value]) => apply(name, value));
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  console.error = () => {};
  globalThis.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const method =
      init?.method ?? (input instanceof Request ? input.method : "GET");
    const answer = (): Response => {
      const custom = respond(url, method);
      if (custom) return custom;
      if (url.pathname.endsWith("/auth/v1/user"))
        return Response.json({ id: USER_ID, email: "admin@example.com" });
      if (url.pathname.endsWith("/rpc/has_role")) return Response.json(isAdmin);
      if (url.pathname.endsWith("/user_roles"))
        return Response.json(isAdmin ? [{ role: "admin" }] : []);
      if (url.pathname.endsWith("/user_profiles"))
        return caller.profileLookupFails
          ? Response.json({ message: "down" }, { status: 500 })
          : Response.json([{ account_status: status }]);
      if (url.pathname.endsWith("/edge_function_logs"))
        return new Response(null, { status: 201 });
      work.push(`${method} ${url.hostname}${url.pathname}`);
      return Response.json([]);
    };
    return Promise.resolve(answer());
  };
  try {
    await run(work);
  } finally {
    // Let the un-awaited invocation log write finish on the fake.
    await new Promise((resolve) => setTimeout(resolve, 0));
    globalThis.fetch = originalFetch;
    console.error = originalError;
    previous.forEach(([name, value]) => apply(name, value));
  }
}
