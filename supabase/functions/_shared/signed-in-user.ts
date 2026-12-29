import { createClient } from "npm:@supabase/supabase-js@2.51.0";

/**
 * The id of the signed-in caller, from a token the Auth server accepts, or
 * null for a visitor. Never read an id from the request body.
 */
export async function signedInUserId(
  url: string,
  anonKey: string,
  req: Request,
): Promise<string | null> {
  const authorization = req.headers.get("Authorization") ?? "";
  const token = /^Bearer\s+(.+)$/i.exec(authorization)?.[1] ?? "";
  // The site sends its public key here when nobody is signed in.
  if (!token || token === anonKey) return null;
  try {
    const { data } = await createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    }).auth.getUser(token);
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}
