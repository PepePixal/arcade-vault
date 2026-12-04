// Target of the OAuth flow (Google, GitHub) started by signInWithProvider.
// Exchanges the PKCE `code` for a session (cookies) and redirects:
// - account with profile → `next`;
// - account without profile (new OAuth signup) → /auth/elegir-nombre?next=...;
// - missing code or failed exchange → /auth?error=oauth.
//
// A cancelled consent or a provider error comes back with `?error=...` and no
// code, so it falls through to the OAuth error message.
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/safe-next-path";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  if (!code) redirect("/auth?error=oauth");

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) redirect("/auth?error=oauth");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", data.user.id)
    .maybeSingle();

  // On a lookup error, /auth/elegir-nombre checks again and sends accounts
  // that already have a profile on to /juego.
  if (profile && !profileError) redirect(next);
  redirect(`/auth/elegir-nombre?next=${encodeURIComponent(next)}`);
}
